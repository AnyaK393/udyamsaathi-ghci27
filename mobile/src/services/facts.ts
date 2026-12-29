export const sample =
  "मला घरचे पापड विकायचे आहेत. माझी बचत ₹20,000 आहे. 250 ग्रॅम पाकिटाची किंमत ₹50 ठेवायची आहे.";
export const keys = [
  "product",
  "available_capital_paise",
  "price_paise",
] as const;
export function parseField(key: string, input: string) {
  const value = input.trim();
  if (key === "product") return value || null;
  const digits = value.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 2406));
  if (key === "expected_units") {
    const n = Number(digits);
    return /^\d+$/.test(digits) && Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  if (!/^\d+(\.\d{1,2})?$/.test(digits)) return null;
  const [whole, fraction = ""] = digits.split(".");
  const amount = Number(whole + fraction.padEnd(2, "0"));
  return Number.isSafeInteger(amount) && (amount > 0 || key !== "price_paise")
    ? amount
    : null;
}
export function display(key: string, value: unknown) {
  if (key === "product") return typeof value === "string" ? value : "";
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? String(key === "expected_units" ? value : value / 100)
    : "";
}
