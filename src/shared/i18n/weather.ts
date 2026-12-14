import { getLang } from "./locale";

/** Open-Meteo's conditions, as `data.rs` names them, in Persian. */
const FA: Record<string, string> = {
  clear: "صاف",
  "mainly clear": "تقریباً صاف",
  "partly cloudy": "نیمه‌ابری",
  cloudy: "ابری",
  haze: "غبارآلود",
  overcast: "ابری",
  fog: "مه",
  drizzle: "نم‌نم باران",
  rain: "باران",
  snow: "برف",
  showers: "رگبار",
  "snow showers": "برف پراکنده",
  thunderstorm: "رعد و برق",
};

/** One word for each condition, for a tile with room for no more ("partly", alone, says nothing). */
const SHORT: Record<string, string> = {
  "mainly clear": "fair",
  "partly cloudy": "cloudy",
  "snow showers": "snow",
  thunderstorm: "storm",
};

/** A weather condition in the UI's language, as a sentence starts; unknown ones pass through. */
export const conditionLabel = (c: string) =>
  getLang() === "fa" ? (FA[c.toLowerCase()] ?? c) : c.charAt(0).toUpperCase() + c.slice(1);

/** As a title over the sky: a clear day is simply sunny. */
export const skyLabel = (c: string, night: boolean) => {
  if (!night && c.toLowerCase() === "clear") return getLang() === "fa" ? "آفتابی" : "Sunny";
  return conditionLabel(c);
};

/** The short form a tile has room for: one word in English, the whole label in Persian. */
export const conditionShort = (c: string) =>
  getLang() === "fa" ? (FA[c.toLowerCase()] ?? c) : (SHORT[c.toLowerCase()] ?? c.split(" ")[0]);
