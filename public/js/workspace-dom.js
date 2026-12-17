// Reuse controls and embeds while applying a group of workspace changes.
const key = (node) =>
  node.nodeType === 1
    ? node.id ||
      node.getAttribute("data-key") ||
      (node.hasAttribute("data-a")
        ? `${node.tagName}:${node.dataset.a}:${node.dataset.args || ""}`
        : node.getAttribute("name")
          ? `${node.tagName}:${node.getAttribute("name")}`
          : null)
    : null;
const compatible = (a, b) =>
  a?.nodeType === b.nodeType && (a.nodeType !== 1 || a.tagName === b.tagName);
function patch(current, next, changed) {
  if (current.nodeType === 3) {
    if (current.data !== next.data) {
      current.data = next.data;
      changed.add(current.parentElement);
    }
    return;
  }
  if (current.nodeType !== 1) return;
  // Keep the draft and its consent state until the keyed request changes.
  if (current.matches('form[data-form="expertsConfirm"]') && current.elements.followUp &&
      next.matches('form[data-form="expertsConfirm"]') && next.elements.followUp) return;
  const editing =
    current === document.activeElement &&
    current.matches("input,textarea,select");
  const detailOpen =
    current.tagName === "DETAILS" && current.open && !next.hasAttribute("open");
  for (const attr of [...current.attributes]) {
    if (
      !next.hasAttribute(attr.name) &&
      !(editing && attr.name === "value") &&
      !(detailOpen && attr.name === "open")
    )
      current.removeAttribute(attr.name);
  }
  for (const attr of next.attributes) {
    if (
      !(editing && attr.name === "value") &&
      current.getAttribute(attr.name) !== attr.value
    )
      current.setAttribute(attr.name, attr.value);
  }
  if (!(editing && current.tagName === "TEXTAREA"))
    children(current, next, changed);
  if (!editing) {
    if (
      current.matches("input:not([type=file]),textarea,select") &&
      current.value !== next.value
    )
      current.value = next.value;
    if (current.matches("input[type=checkbox],input[type=radio]"))
      current.checked = next.checked;
  }
}
function children(current, next, changed) {
  const keyed = new Map(
    [...current.childNodes].filter((n) => key(n)).map((n) => [key(n), n]),
  );
  let cursor = current.firstChild;
  for (const desired of [...next.childNodes]) {
    const id = key(desired);
    let node = id ? keyed.get(id) : cursor && !key(cursor) ? cursor : null;
    if (node && !compatible(node, desired)) node = null;
    if (!node) {
      node = desired.cloneNode(true);
      current.insertBefore(node, cursor);
    } else {
      if (node !== cursor) current.insertBefore(node, cursor);
      patch(node, desired, changed);
    }
    cursor = node.nextSibling;
  }
  while (cursor) {
    const remove = cursor;
    cursor = cursor.nextSibling;
    remove.remove();
  }
}
export function updateWorkspace(root, html) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const changed = new Set();
  children(root, template.content, changed);
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const rows = new Set(
      [...changed]
        .map((el) => el?.closest("tr,.variant-images,.bd-total"))
        .filter(Boolean),
    );
    for (const row of rows)
      row.animate?.(
        [
          { backgroundColor: "var(--brand-soft)" },
          { backgroundColor: "transparent" },
        ],
        { duration: 650 },
      );
  }
}
