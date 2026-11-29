/**
 * What the Markets widget can watch, and what it can price things in. The
 * native side keeps its own list of what each symbol maps to upstream; this
 * one is for people — names in both languages, grouped the way the picker
 * shows them.
 */
import { getLang } from "@/shared/i18n/locale";

export type MarketGroup = "crypto" | "metal" | "fiat";

export interface MarketItem {
  symbol: string;
  group: MarketGroup;
  en: string;
  fa: string;
}

export const MARKET_ITEMS: MarketItem[] = [
  // crypto
  { symbol: "BTC", group: "crypto", en: "Bitcoin", fa: "بیت‌کوین" },
  { symbol: "ETH", group: "crypto", en: "Ethereum", fa: "اتریوم" },
  { symbol: "USDT", group: "crypto", en: "Tether", fa: "تتر" },
  { symbol: "BNB", group: "crypto", en: "BNB", fa: "بی‌ان‌بی" },
  { symbol: "SOL", group: "crypto", en: "Solana", fa: "سولانا" },
  { symbol: "XRP", group: "crypto", en: "XRP", fa: "ریپل" },
  { symbol: "TON", group: "crypto", en: "Toncoin", fa: "تون‌کوین" },
  { symbol: "DOGE", group: "crypto", en: "Dogecoin", fa: "دوج‌کوین" },
  { symbol: "TRX", group: "crypto", en: "TRON", fa: "ترون" },
  { symbol: "ADA", group: "crypto", en: "Cardano", fa: "کاردانو" },
  { symbol: "AVAX", group: "crypto", en: "Avalanche", fa: "آوالانچ" },
  { symbol: "LTC", group: "crypto", en: "Litecoin", fa: "لایت‌کوین" },
  { symbol: "DOT", group: "crypto", en: "Polkadot", fa: "پولکادات" },
  { symbol: "LINK", group: "crypto", en: "Chainlink", fa: "چین‌لینک" },
  { symbol: "BCH", group: "crypto", en: "Bitcoin Cash", fa: "بیت‌کوین کش" },
  { symbol: "XLM", group: "crypto", en: "Stellar", fa: "استلار" },
  { symbol: "SHIB", group: "crypto", en: "Shiba Inu", fa: "شیبا" },
  { symbol: "NOT", group: "crypto", en: "Notcoin", fa: "نات‌کوین" },
  { symbol: "PEPE", group: "crypto", en: "Pepe", fa: "پپه" },
  { symbol: "SUI", group: "crypto", en: "Sui", fa: "سویی" },
  { symbol: "NEAR", group: "crypto", en: "NEAR", fa: "نیر" },
  { symbol: "ATOM", group: "crypto", en: "Cosmos", fa: "کازماس" },
  { symbol: "UNI", group: "crypto", en: "Uniswap", fa: "یونی‌سواپ" },
  { symbol: "MATIC", group: "crypto", en: "Polygon", fa: "پالیگان" },
  { symbol: "USDC", group: "crypto", en: "USD Coin", fa: "یو‌اس‌دی کوین" },
  // gold
  { symbol: "XAU", group: "metal", en: "Gold · ounce", fa: "انس طلا" },
  { symbol: "G18", group: "metal", en: "Gold 18k · gram", fa: "طلای ۱۸ عیار · گرم" },
  { symbol: "G24", group: "metal", en: "Gold 24k · gram", fa: "طلای ۲۴ عیار · گرم" },
  // currencies
  { symbol: "USD", group: "fiat", en: "US dollar", fa: "دلار آمریکا" },
  { symbol: "EUR", group: "fiat", en: "Euro", fa: "یورو" },
  { symbol: "GBP", group: "fiat", en: "British pound", fa: "پوند انگلیس" },
  { symbol: "AED", group: "fiat", en: "UAE dirham", fa: "درهم امارات" },
  { symbol: "TRY", group: "fiat", en: "Turkish lira", fa: "لیر ترکیه" },
  { symbol: "CNY", group: "fiat", en: "Chinese yuan", fa: "یوان چین" },
  { symbol: "CAD", group: "fiat", en: "Canadian dollar", fa: "دلار کانادا" },
  { symbol: "AUD", group: "fiat", en: "Australian dollar", fa: "دلار استرالیا" },
  { symbol: "CHF", group: "fiat", en: "Swiss franc", fa: "فرانک سوئیس" },
  { symbol: "JPY", group: "fiat", en: "Japanese yen", fa: "ین ژاپن" },
  { symbol: "RUB", group: "fiat", en: "Russian ruble", fa: "روبل روسیه" },
  { symbol: "INR", group: "fiat", en: "Indian rupee", fa: "روپیه هند" },
  { symbol: "SAR", group: "fiat", en: "Saudi riyal", fa: "ریال عربستان" },
  { symbol: "IQD", group: "fiat", en: "Iraqi dinar", fa: "دینار عراق" },
  { symbol: "AFN", group: "fiat", en: "Afghan afghani", fa: "افغانی" },
  { symbol: "KRW", group: "fiat", en: "South Korean won", fa: "وون کره" },
  { symbol: "SEK", group: "fiat", en: "Swedish krona", fa: "کرون سوئد" },
  { symbol: "NOK", group: "fiat", en: "Norwegian krone", fa: "کرون نروژ" },
];

const BY_SYMBOL = new Map(MARKET_ITEMS.map((i) => [i.symbol, i]));

export const marketItem = (symbol: string) => BY_SYMBOL.get(symbol);

export interface QuoteCurrency {
  code: string;
  en: string;
  fa: string;
  /** a sign that sits before the number; otherwise the short name follows it */
  sign?: string;
  /** the short name shown after a price, per language */
  unit?: { en: string; fa: string };
}

/** Currencies every price can be shown in. */
export const QUOTES: QuoteCurrency[] = [
  { code: "USD", en: "US dollar", fa: "دلار آمریکا", sign: "$" },
  { code: "IRT", en: "Iranian toman", fa: "تومان", unit: { en: "toman", fa: "تومان" } },
  { code: "IRR", en: "Iranian rial", fa: "ریال", unit: { en: "rial", fa: "ریال" } },
  { code: "EUR", en: "Euro", fa: "یورو", sign: "€" },
  { code: "GBP", en: "British pound", fa: "پوند", sign: "£" },
  { code: "AED", en: "UAE dirham", fa: "درهم", unit: { en: "AED", fa: "درهم" } },
  { code: "TRY", en: "Turkish lira", fa: "لیر", sign: "₺" },
  { code: "CNY", en: "Chinese yuan", fa: "یوان", unit: { en: "CNY", fa: "یوان" } },
  { code: "CAD", en: "Canadian dollar", fa: "دلار کانادا", unit: { en: "CAD", fa: "CAD" } },
  { code: "AUD", en: "Australian dollar", fa: "دلار استرالیا", unit: { en: "AUD", fa: "AUD" } },
  { code: "CHF", en: "Swiss franc", fa: "فرانک", unit: { en: "CHF", fa: "فرانک" } },
  { code: "JPY", en: "Japanese yen", fa: "ین", sign: "¥" },
  { code: "RUB", en: "Russian ruble", fa: "روبل", sign: "₽" },
  { code: "INR", en: "Indian rupee", fa: "روپیه", sign: "₹" },
];

export const quoteOf = (code: string) => QUOTES.find((q) => q.code === code) ?? QUOTES[0];

/** The name for a symbol or currency in the current language. */
export const localName = (i: { en: string; fa: string } | undefined, fallback: string) =>
  i ? (getLang() === "fa" ? i.fa : i.en) : fallback;
