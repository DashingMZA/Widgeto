import { useQuery } from "@tanstack/react-query";
import { fetchMarkets, fetchWeather, type Asset, type Weather } from "@/shared/ipc/commands";
import { isTauri } from "@/shared/lib/env";
import { useSlowdown } from "../lib/useSlowdown";

/** Shown until the command answers, and kept if it never does. */
export const SAMPLE_WEATHER: Weather = {
  place: "Amsterdam",
  country: "NL",
  tempC: 21,
  feelsC: 20,
  humidity: 38,
  windKph: 11,
  condition: "partly cloudy",
  icon: "part",
  forecast: [],
};

/** A gentle made-up week, so the sample tile shows its chart too. */
const wave = (base: number, n: number, drift: number) =>
  Array.from({ length: n }, (_, i) => base * (1 + Math.sin(i / 3.2) * 0.012 + (i / n) * drift));

const sample = (symbol: string, name: string, price: number, change24h: number): Asset => ({
  symbol,
  kind: "crypto",
  name,
  price,
  change24h,
  change7d: change24h * 2.1,
  spark24h: wave(price / (1 + change24h / 100), 25, change24h / 100),
  spark7d: wave(price / (1 + (change24h * 2.1) / 100), 56, (change24h * 2.1) / 100),
});

export const SAMPLE_ASSETS: Asset[] = [
  sample("BTC", "Bitcoin", 94_210, 2.4),
  sample("ETH", "Ethereum", 3_182, -1.1),
  sample("SOL", "Solana", 188.4, 0.8),
];

export function useWeather(place: string, lat: number | null, lon: number | null, sec = 600) {
  const slow = useSlowdown();
  const q = useQuery({
    queryKey: ["weather", place, lat, lon],
    queryFn: () => fetchWeather(place, lat, lon),
    enabled: isTauri(),
    refetchInterval: sec * 1000 * slow,
  });
  return {
    data: q.data ?? SAMPLE_WEATHER,
    live: !!q.data,
    source: q.data?.source,
    refetch: q.refetch,
  };
}

export function useMarkets(symbols: string[], quote: string, sec = 60) {
  const slow = useSlowdown();
  const key = symbols.join(",");
  const q = useQuery({
    queryKey: ["markets", key, quote],
    queryFn: () => fetchMarkets(key.split(","), quote),
    enabled: isTauri() && symbols.length > 0,
    refetchInterval: sec * 1000 * slow,
    // switching the quote currency keeps the old rows up until the new ones land
    placeholderData: (prev) => prev,
  });
  const live = !!q.data?.assets?.length;
  return {
    assets: live ? q.data!.assets : SAMPLE_ASSETS,
    live,
    /** the currency the rows are actually in — the sample is always dollars */
    quote: live ? q.data!.quote : "USD",
    rateSource: q.data?.rateSource ?? null,
    source: q.data?.source,
    refetch: q.refetch,
  };
}
