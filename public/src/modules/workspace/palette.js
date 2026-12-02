import { el, icon } from "../../ui.js";
import { searchModules, searchWorkspace } from "./model.js";

const pages = ["home", ...searchModules, "reminders", "settings", "search"];

export function paletteMatches(snapshot, query, locale, text) {
  const phrase = query.trim();
  const folded = phrase.normalize("NFC").toLocaleLowerCase(locale);
  const commands = pages.filter(route => text[route].toLocaleLowerCase(locale).includes(folded))
    .map(route => ({ href: `#/${route}`, glyph: route, title: text[route], description: text.experience.page }));
  if (!phrase) return commands;
  const records = snapshot ? searchWorkspace(snapshot, { query: phrase, module: "all" }, locale, text) : [];
  return [...commands, ...records.slice(0, 10 - commands.length).map(({ id, ref, title }) => ({
    href: id, glyph: ref.route, title, description: `${text[ref.route]} · ${text.integration.types[ref.store]}`,
  }))];
}

export function mountPalette(context, navigate, restoreFocus) {
  const dialog = el("dialog", { class: "command-panel", "aria-labelledby": "command-title" });
  const input = el("input", { id: "command-query", type: "text", role: "combobox", "aria-autocomplete": "list",
    "aria-controls": "command-results", "aria-expanded": "true", autocomplete: "off", maxlength: 250, autofocus: true });
  const title = el("h2", { id: "command-title", class: "sr-only" });
  const close = el("button", { type: "button", class: "command-close" }, icon("close"));
  const results = el("div", { id: "command-results", role: "listbox" });
  const status = el("p", { class: "command-status muted", role: "status" });
  const all = el("button", { type: "button", class: "command-all" });
  dialog.append(title, el("div", { class: "command-field" }, icon("search"), input, close),
    el("div", { class: "command-body" }, results, status),
    el("footer", { class: "command-footer" }, all));
  document.body.append(dialog);
  let choices = [];
  let active = 0;
  let trigger;

  function select(index, scroll) {
    active = index;
    Array.from(results.children).forEach((option, optionIndex) => option.setAttribute("aria-selected", String(optionIndex === index)));
    const option = results.children[index];
    if (option) {
      input.setAttribute("aria-activedescendant", option.id);
      if (scroll) option.scrollIntoView({ block: "nearest" });
    } else input.removeAttribute("aria-activedescendant");
  }

  function refresh(reset = false) {
    if (!dialog.open) return;
    const { snapshot, locale, text, loading } = context();
    const words = text.experience;
    const previous = choices[active]?.href;
    choices = paletteMatches(snapshot, input.value, locale, text);
    title.textContent = words.commandTitle;
    input.placeholder = words.commandHint;
    input.setAttribute("aria-label", words.commandTitle);
    results.setAttribute("aria-label", text.integration.results);
    close.setAttribute("aria-label", text.cancel);
    all.textContent = words.fullSearch;
    status.textContent = choices.length ? "" : !snapshot && input.value.trim()
      ? (loading ? text.integration.loading : text.integration.unavailable) : text.integration.noMatches;
    results.replaceChildren(...choices.map((choice, index) =>
      el("div", { class: "command-option", id: `command-option-${index}`, role: "option", "data-choice": index },
        el("span", { class: `module-icon ${choice.glyph}` }, icon(choice.glyph)),
        el("span", { class: "command-option-copy" }, el("strong", {}, choice.title), el("small", {}, choice.description)),
        icon("arrow-up-right"))));
    const index = reset ? 0 : Math.max(0, choices.findIndex(choice => choice.href === previous));
    select(choices.length ? index : -1);
  }

  function go(href, query) {
    trigger = undefined;
    dialog.close();
    navigate(href, query);
  }

  input.addEventListener("input", () => refresh(true));
  input.addEventListener("keydown", event => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter" && choices[active]) {
      event.preventDefault();
      go(choices[active].href);
    } else if (["ArrowUp", "ArrowDown"].includes(event.key) && choices.length) {
      event.preventDefault();
      const offset = event.key === "ArrowDown" ? 1 : -1;
      select((active + offset + choices.length) % choices.length, true);
    }
  });
  results.addEventListener("click", event => {
    const option = event.target.closest("[data-choice]");
    if (option) go(choices[Number(option.dataset.choice)].href);
  });
  close.addEventListener("click", () => dialog.close());
  all.addEventListener("click", () => go("#/search", input.value.trim()));
  dialog.addEventListener("close", () => {
    if (dialog.open || trigger === undefined) return;
    restoreFocus(trigger);
    trigger = undefined;
  });

  return {
    open(focusKey) {
      if (dialog.open || document.querySelector("dialog[open]")) return;
      trigger = focusKey ?? null;
      input.value = "";
      dialog.showModal();
      refresh(true);
      input.focus();
    },
    refresh,
    isOpen: () => dialog.open,
    leave() {
      if (!dialog.open) return;
      trigger = undefined;
      dialog.close();
    },
  };
}
