export const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};
export const opt = (fd: FormData, k: string) => str(fd, k) || null;
export const bool = (fd: FormData, k: string) => fd.get(k) === "on" || fd.get(k) === "true";
export const decStr = (fd: FormData, k: string, fallback = "0") => {
  const v = str(fd, k).replace(/,/g, "");
  return v === "" || isNaN(Number(v)) ? fallback : v;
};
export const intOr = (fd: FormData, k: string, fallback: number) => {
  const n = parseInt(str(fd, k), 10);
  return Number.isFinite(n) ? n : fallback;
};
