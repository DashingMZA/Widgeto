import { useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchMarkets, fetchWeather, type Asset, type Weather } from "@/shared/ipc/commands";
import { isTauri } from "@/shared/lib/env";
import { useOnline } from "@/shared/lib/useOnline";
import { weatherProblem } from "@/shared/weather/problem";
import { useSlowdown } from "../lib/useSlowdown";

/** How often to ask again while the weather shown is missing or out of date. */
const RETRY_SEC = 60;

/** Stands in outside the app, where there is no command to ask. */
export const SAMPLE_WEATHER: Weather = {
  place: "Amsterdam",
  country: "NL",
  tempC: 21,
  feelsC: 20,
  humidity: 38,
  windKph: 11,
  condition: "partly cloudy",
  icon: "part",
  forecast: [{ day: "Today", icon: "part", hiC: 24, loC: 15 }],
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
  const online = useOnline();
  const q = useQuery({
    queryKey: ["weather", place, lat, lon],
    queryFn: () => fetchWeather(place, lat, lon),
    enabled: isTauri(),
    // the command is local and has its own cache, so ask it even with no
    // network rather than pausing with nothing to say
    networkMode: "always",
    refetchOnReconnect: "always",
    refetchInterval: (query) => {
      const behind = query.state.status === "error" || query.state.data?.source === "stale";
      return (behind ? Math.min(sec, RETRY_SEC) : sec) * 1000 * slow;
    },
  });
  // a retry with nothing to show goes back to "pending" and drops its error;
  // it is still the failed tile until something answers
  const lastError = useRef<unknown>(null);
  if (q.error) lastError.current = q.error;
  const failed = !q.data && (q.isError || q.errorUpdateCount > 0);
  return {
    data: q.data ?? SAMPLE_WEATHER,
    live: !!q.data,
    /** in the app and still waiting for the first answer */
    loading: isTauri() && !q.data && !failed,
    /** why there is nothing at all to show */
    problem: failed ? weatherProblem(lastError.current, online) : null,
    online,
    /** when what is shown was fetched, if nothing newer could be had */
    behind:
      q.data && (!online || q.isError || q.data.source === "stale")
        ? q.dataUpdatedAt - q.data.age * 1000
        : null,
    retrying: q.isFetching,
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
