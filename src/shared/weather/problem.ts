/** Why there is no fresh weather, in terms a person can act on. */
export type WeatherProblem = "offline" | "place" | "unreachable";

export function weatherProblem(error: unknown, online: boolean): WeatherProblem {
  if (!online) return "offline";
  // the one failure `data.rs` names; anything else is the way to the service
  return String(error).includes("no place matches") ? "place" : "unreachable";
}

/** How long ago something was fetched, in the largest whole unit worth saying. */
export function since(at: number, now: number): { unit: "min" | "h"; n: number } {
  const min = Math.max(1, Math.round((now - at) / 60_000));
  return min < 60 ? { unit: "min", n: min } : { unit: "h", n: Math.round(min / 60) };
}
