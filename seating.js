(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AthenaeumSeating = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const SEATED_KEY = "athenaeum.seated";
  const TABLE_KEY = "athenaeum.table";

  function idsOf(seated) {
    if (!Array.isArray(seated)) return [];
    return seated.filter((id) => typeof id === "string" && id.trim()).map((id) => id.trim());
  }

  function canClear(seated) {
    return idsOf(seated).length > 0;
  }

  function cleared() {
    return [];
  }

  function persistSeated(storage, seated, tableId) {
    if (!storage || typeof storage.setItem !== "function") return false;
    try {
      storage.setItem(SEATED_KEY, JSON.stringify(idsOf(seated)));
      if (typeof tableId === "string" && tableId) {
        storage.setItem(TABLE_KEY, JSON.stringify(tableId));
      }
      return true;
    } catch (err) {
      return false;
    }
  }

  function isSittingHash(hash) {
    const text = String(hash || "").replace(/^#/, "");
    return text.indexOf("s=") === 0 || text.indexOf("t=") === 0;
  }

  function placeAfterClear(locationLike) {
    const pathname = (locationLike && locationLike.pathname) || "";
    const search = String((locationLike && locationLike.search) || "");
    const hash = String((locationLike && locationLike.hash) || "");
    const params = new URLSearchParams(search.charAt(0) === "?" ? search.slice(1) : search);
    params.delete("sitting");
    const nextSearch = params.toString();
    const nextHash = isSittingHash(hash) ? "" : hash;
    return pathname + (nextSearch ? "?" + nextSearch : "") + nextHash;
  }

  return {
    SEATED_KEY,
    TABLE_KEY,
    idsOf,
    canClear,
    cleared,
    persistSeated,
    isSittingHash,
    placeAfterClear
  };
});
