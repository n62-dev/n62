// SPDX-License-Identifier: GPL-3.0-or-later
// The brightness the page is in (index.html sets data-brightness on <html>; Settings changes it through applyTheme).
let current = $state<"dark" | "light">(document.documentElement.dataset["brightness"] === "light" ? "light" : "dark");
new MutationObserver(() => {
  current = document.documentElement.dataset["brightness"] === "light" ? "light" : "dark";
}).observe(document.documentElement, { attributes: true, attributeFilter: ["data-brightness"] });
export const brightness = (): "dark" | "light" => current;
/** The family the page is in (R153: N62 Light draws its curves in its own list). */
let fam = $state<string>(document.documentElement.dataset["family"] ?? "n62");
new MutationObserver(() => {
  fam = document.documentElement.dataset["family"] ?? "n62";
}).observe(document.documentElement, { attributes: true, attributeFilter: ["data-family"] });
export const family = (): string => fam;
/** R710: High contrast on or off (data-contrast; its tokens differ, so Plot's canvas reads them again). */
let hc = $state<boolean>(document.documentElement.dataset["contrast"] === "high");
new MutationObserver(() => {
  hc = document.documentElement.dataset["contrast"] === "high";
}).observe(document.documentElement, { attributes: true, attributeFilter: ["data-contrast"] });
export const highContrast = (): boolean => hc;
