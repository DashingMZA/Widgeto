//! Prices for the Markets widget: crypto, gold and fiat currencies, quoted in
//! any of a handful of currencies — the Iranian rial and toman included.
//!
//! Everything is reduced to "per US dollar" first and converted to the quote
//! currency last, so each upstream is asked one question and cached on its
//! own beat:
//!
//! - CoinGecko — crypto and gold (via PAX Gold, one token per troy ounce),
//!   with 24 h / 7 d change and a 7-day hourly sparkline, in one request.
//! - ExchangeRate-API — fiat rates against the dollar, refreshed daily.
//! - Nobitex — the open-market rial, from its USDT/IRR book. The official rate
//!   is a different number altogether, so it is only a fallback, and the
//!   payload says when it was used.

use std::collections::HashMap;
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::cache::{through, Fetched, Source};
use crate::data::get_json;

/* ---------------------------------------------------------------- catalogue */

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    Crypto,
    Metal,
    Fiat,
}

/// Symbol → CoinGecko id, for everything CoinGecko prices.
fn coin_id(symbol: &str) -> Option<&'static str> {
    Some(match symbol {
        "BTC" => "bitcoin",
        "ETH" => "ethereum",
        "USDT" => "tether",
        "USDC" => "usd-coin",
        "BNB" => "binancecoin",
        "SOL" => "solana",
        "XRP" => "ripple",
        "ADA" => "cardano",
        "DOGE" => "dogecoin",
        "TRX" => "tron",
        "TON" => "the-open-network",
        "AVAX" => "avalanche-2",
        "DOT" => "polkadot",
        "LINK" => "chainlink",
        "MATIC" => "matic-network",
        "LTC" => "litecoin",
        "BCH" => "bitcoin-cash",
        "SHIB" => "shiba-inu",
        "XLM" => "stellar",
        "NOT" => "notcoin",
        "UNI" => "uniswap",
        "ATOM" => "cosmos",
        "NEAR" => "near",
        "SUI" => "sui",
        "PEPE" => "pepe",
        // gold rides on PAX Gold: one token is one troy ounce
        "XAU" | "G18" | "G24" => "pax-gold",
        _ => return None,
    })
}

/// Fiat currencies that can be watched or quoted in.
const FIAT: [&str; 18] = [
    "USD", "EUR", "GBP", "CHF", "JPY", "CNY", "CAD", "AUD", "AED", "TRY", "RUB", "INR", "SAR",
    "IQD", "AFN", "KRW", "SEK", "NOK",
];

const TROY_OUNCE_G: f64 = 31.103_476_8;

fn kind_of(symbol: &str) -> Option<Kind> {
    match symbol {
        "XAU" | "G18" | "G24" => Some(Kind::Metal),
        s if coin_id(s).is_some() => Some(Kind::Crypto),
        s if FIAT.contains(&s) => Some(Kind::Fiat),
        _ => None,
    }
}

/// How much of one PAX Gold ounce a symbol is worth: an ounce, or a gram of
/// 24 or 18 karat.
fn gold_factor(symbol: &str) -> f64 {
    match symbol {
        "G24" => 1.0 / TROY_OUNCE_G,
        "G18" => 0.75 / TROY_OUNCE_G,
        _ => 1.0,
    }
}

/* ------------------------------------------------------------------ payload */

#[derive(Serialize, Deserialize, Clone)]
pub struct Asset {
    symbol: String,
    /// "crypto" | "metal" | "fiat"
    kind: String,
    name: String,
    price: f64,
    /// `None` when there is nothing honest to say (most fiat pairs)
    #[serde(rename = "change24h")]
    change_24h: Option<f64>,
    #[serde(rename = "change7d")]
    change_7d: Option<f64>,
    /// last 24 hours, hourly — empty when the source has no history
    #[serde(rename = "spark24h")]
    spark_24h: Vec<f64>,
    /// last 7 days, every three hours
    #[serde(rename = "spark7d")]
    spark_7d: Vec<f64>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Markets {
    assets: Vec<Asset>,
    /// the currency every price is in
    quote: String,
    /// for the rial and toman: "market" (open market) or "official"
    #[serde(rename = "rateSource")]
    rate_source: Option<String>,
}

/* ---------------------------------------------------------------- upstreams */

#[derive(Serialize, Deserialize, Clone)]
struct Coin {
    id: String,
    name: String,
    current_price: Option<f64>,
    price_change_percentage_24h_in_currency: Option<f64>,
    price_change_percentage_7d_in_currency: Option<f64>,
    sparkline_in_7d: Option<Spark>,
}

#[derive(Serialize, Deserialize, Clone)]
struct Spark {
    price: Vec<f64>,
}

async fn coins(ids: &[&str]) -> Result<Fetched<Vec<Coin>>, String> {
    let mut ids: Vec<&str> = ids.to_vec();
    ids.sort_unstable();
    ids.dedup();
    let joined = ids.join(",");
    through(&format!("cg:{joined}"), Duration::from_secs(60), || async {
        get_json::<Vec<Coin>>(&format!(
            "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids={joined}\
&sparkline=true&price_change_percentage=24h,7d&per_page=50"
        ))
        .await
    })
    .await
}

#[derive(Deserialize)]
struct ErApi {
    rates: HashMap<String, f64>,
}

/// Units of each currency per US dollar.
async fn fiat_rates() -> Result<Fetched<HashMap<String, f64>>, String> {
    through("fx:usd", Duration::from_secs(60 * 60), || async {
        let r: ErApi = get_json("https://open.er-api.com/v6/latest/USD").await?;
        Ok(r.rates)
    })
    .await
}

#[derive(Serialize, Deserialize, Clone)]
struct RialRate {
    /// rials per US dollar (Tether, which tracks it on the open market)
    rial: f64,
    /// percent, over the last day
    change: Option<f64>,
}

/// Nobitex sends numbers as strings; accept either.
fn num(v: &serde_json::Value) -> Option<f64> {
    match v {
        serde_json::Value::String(s) => s.parse().ok(),
        serde_json::Value::Number(n) => n.as_f64(),
        _ => None,
    }
}

async fn open_market_rial() -> Result<Fetched<RialRate>, String> {
    through("irr:market", Duration::from_secs(60), || async {
        let v: serde_json::Value =
            get_json("https://apiv2.nobitex.ir/market/stats?srcCurrency=usdt&dstCurrency=rls")
                .await?;
        let s = &v["stats"]["usdt-rls"];
        let rial = num(&s["latest"])
            .filter(|r| *r > 0.0)
            .ok_or("no USDT/IRR price")?;
        Ok(RialRate {
            rial,
            change: num(&s["dayChange"]),
        })
    })
    .await
}

/* -------------------------------------------------------------- composition */

/// The worst of two provenances, and the older of two ages.
fn worse(a: (Source, u64), b: (Source, u64)) -> (Source, u64) {
    let rank = |s: Source| match s {
        Source::Cache => 0,
        Source::Live => 1,
        Source::Stale => 2,
    };
    let s = if rank(b.0) > rank(a.0) { b.0 } else { a.0 };
    (s, a.1.max(b.1))
}

/// Compound two percentage moves: an asset against the dollar, and the dollar
/// against the quote currency.
fn compound(a: Option<f64>, b: Option<f64>) -> Option<f64> {
    match (a, b) {
        (Some(a), Some(b)) => Some(((1.0 + a / 100.0) * (1.0 + b / 100.0) - 1.0) * 100.0),
        (Some(a), None) => Some(a),
        (None, Some(b)) => Some(b),
        (None, None) => None,
    }
}

fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

/// Every `step`-th point, always ending on the latest one.
fn thin(points: &[f64], step: usize) -> Vec<f64> {
    if points.is_empty() {
        return vec![];
    }
    let last = points.len() - 1;
    let mut out: Vec<f64> = (0..=last).rev().step_by(step).map(|i| points[i]).collect();
    out.reverse();
    out
}

#[tauri::command]
pub async fn markets(symbols: Vec<String>, quote: Option<String>) -> Result<Fetched<Markets>, String> {
    let mut wanted: Vec<String> = Vec::new();
    for s in symbols.iter().map(|s| s.trim().to_uppercase()) {
        if kind_of(&s).is_some() && !wanted.contains(&s) {
            wanted.push(s);
        }
    }
    wanted.truncate(12);
    if wanted.is_empty() {
        wanted = vec!["BTC".into(), "ETH".into(), "SOL".into()];
    }

    let quote = quote.unwrap_or_default().trim().to_uppercase();
    let quote = if quote == "IRR" || quote == "IRT" || FIAT.contains(&quote.as_str()) {
        quote
    } else {
        "USD".to_string()
    };
    let rial = quote == "IRR" || quote == "IRT";

    let ids: Vec<&str> = wanted.iter().filter_map(|s| coin_id(s)).collect();
    let needs_fx = (quote != "USD" && !rial) || wanted.iter().any(|s| kind_of(s) == Some(Kind::Fiat));

    // the three upstreams are independent; ask them together
    use tauri::async_runtime::spawn;
    let cg = (!ids.is_empty()).then(|| spawn(async move { coins(&ids).await }));
    let fx = (needs_fx || rial).then(|| spawn(fiat_rates()));
    let irr = rial.then(|| spawn(open_market_rial()));
    let cg = match cg { Some(h) => h.await.ok(), None => None };
    let fx = match fx { Some(h) => h.await.ok(), None => None };
    let irr = match irr { Some(h) => h.await.ok(), None => None };

    let mut prov = (Source::Cache, 0u64);
    let mut note = |f: (Source, u64)| prov = worse(prov, f);

    let cg = match cg {
        Some(Ok(f)) => {
            note((f.source, f.age));
            Some(f.data)
        }
        _ => None,
    };
    let fx = match fx {
        Some(Ok(f)) => {
            note((f.source, f.age));
            Some(f.data)
        }
        _ => None,
    };

    // units of the quote currency per dollar, and how that moved today
    let mut rate_source = None;
    let (per_usd, quote_move) = if quote == "USD" {
        (Some(1.0), None)
    } else if rial {
        let scale = if quote == "IRT" { 0.1 } else { 1.0 };
        match irr {
            Some(Ok(f)) => {
                note((f.source, f.age));
                rate_source = Some("market".to_string());
                (Some(f.data.rial * scale), f.data.change)
            }
            _ => match fx.as_ref().and_then(|r| r.get("IRR")) {
                Some(r) => {
                    rate_source = Some("official".to_string());
                    (Some(r * scale), None)
                }
                None => (None, None),
            },
        }
    } else {
        (fx.as_ref().and_then(|r| r.get(&quote).copied()), None)
    };
    let per_usd = per_usd.ok_or_else(|| format!("no {quote} exchange rate"))?;

    let by_id: HashMap<&str, &Coin> = cg
        .as_ref()
        .map(|v| v.iter().map(|c| (c.id.as_str(), c)).collect())
        .unwrap_or_default();

    let mut assets = Vec::new();
    for sym in &wanted {
        let kind = kind_of(sym).expect("filtered above");
        match kind {
            Kind::Crypto | Kind::Metal => {
                let Some(c) = coin_id(sym).and_then(|id| by_id.get(id)) else { continue };
                let Some(usd) = c.current_price else { continue };
                let k = gold_factor(sym) * per_usd;
                let spark: Vec<f64> = c
                    .sparkline_in_7d
                    .as_ref()
                    .map(|s| s.price.iter().map(|p| p * k).collect())
                    .unwrap_or_default();
                let tail = spark.len().saturating_sub(25);
                assets.push(Asset {
                    symbol: sym.clone(),
                    kind: if kind == Kind::Metal { "metal" } else { "crypto" }.into(),
                    name: match sym.as_str() {
                        "XAU" => "Gold · ounce".into(),
                        "G24" => "Gold 24k · gram".into(),
                        "G18" => "Gold 18k · gram".into(),
                        _ => c.name.clone(),
                    },
                    price: usd * k,
                    change_24h: compound(c.price_change_percentage_24h_in_currency, quote_move).map(round2),
                    change_7d: c.price_change_percentage_7d_in_currency.map(round2),
                    spark_24h: spark[tail..].to_vec(),
                    spark_7d: thin(&spark, 3),
                });
            }
            Kind::Fiat => {
                if *sym == quote {
                    continue;
                }
                let units = if sym == "USD" {
                    Some(1.0)
                } else {
                    fx.as_ref().and_then(|r| r.get(sym).copied())
                };
                let Some(units) = units.filter(|u| *u > 0.0) else { continue };
                assets.push(Asset {
                    symbol: sym.clone(),
                    kind: "fiat".into(),
                    name: sym.clone(),
                    price: per_usd / units,
                    // the open-market rial is the only fiat move we see daily;
                    // against it, every currency moves with the dollar
                    change_24h: quote_move.map(round2),
                    change_7d: None,
                    spark_24h: vec![],
                    spark_7d: vec![],
                });
            }
        }
    }

    if assets.is_empty() {
        return Err("no prices available".into());
    }

    Ok(Fetched {
        data: Markets {
            assets,
            quote,
            rate_source,
        },
        source: prov.0,
        age: prov.1,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn symbols_are_classified() {
        assert!(kind_of("BTC") == Some(Kind::Crypto));
        assert!(kind_of("G18") == Some(Kind::Metal));
        assert!(kind_of("EUR") == Some(Kind::Fiat));
        assert!(kind_of("IRR").is_none(), "the rial is a quote, not an asset");
        assert!(kind_of("NOPE").is_none());
    }

    #[test]
    fn moves_compound() {
        let v = compound(Some(10.0), Some(10.0)).unwrap();
        assert!((v - 21.0).abs() < 1e-9);
        assert_eq!(compound(None, None), None);
    }

    #[test]
    fn thinning_keeps_the_latest_point() {
        let pts: Vec<f64> = (0..10).map(f64::from).collect();
        assert_eq!(thin(&pts, 3), vec![0.0, 3.0, 6.0, 9.0]);
        assert_eq!(thin(&pts[..8], 3), vec![1.0, 4.0, 7.0]);
    }

    #[tokio::test]
    #[ignore = "needs network"]
    async fn prices_in_toman() {
        let r = markets(vec!["BTC".into(), "USD".into(), "G18".into()], Some("IRT".into()))
            .await
            .expect("markets");
        for a in &r.data.assets {
            println!("{} {:.0} {:?}", a.symbol, a.price, a.change_24h);
        }
        println!("rate source: {:?}", r.data.rate_source);
        assert_eq!(r.data.assets.len(), 3);
    }
}
