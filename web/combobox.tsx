import { Tip } from "./tooltip";
import { Combobox } from "@base-ui/react/combobox";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { useId, useMemo, useState } from "react";
import type { Config } from "./logic";

type Option = { value: string; name: string; code?: string; alias?: string };
export function clinicalOptions(c: Config) {
  const byName = (a: Option, b: Option) => a.name.localeCompare(b.name);
  return {
    diagnosis: Object.entries(c.diagnoses)
      .map(([code, alias]) => ({
        value: code,
        code,
        alias,
        name: code === "44054006" ? "Type 2 diabetes" : alias,
      }))
      .sort(byName),
    drug: c.drugs
      .map((value) => ({
        value,
        name: value[0].toUpperCase() + value.slice(1),
      }))
      .sort(byName),
    code: Object.entries(c.labs)
      .map(([code, [alias]]) => ({
        value: code,
        code,
        alias,
        name: code === "4548-4" ? "HbA1c" : alias,
      }))
      .sort(byName),
  };
}

function display(item: Option) {
  return item.code ? item.name + " · " + item.code : item.name;
}
function search(items: Option[], input: string) {
  const query = input.trim().toLowerCase();
  if (!query) return items;
  const words = query.split(/\s+/);
  const rank = (item: Option) => {
    const terms = [item.name, item.alias ?? "", item.code ?? ""].map((t) =>
      t.toLowerCase(),
    );
    if (terms.includes(query)) return 0;
    if (terms.some((t) => t.startsWith(query))) return 1;
    if (terms.some((t) => t.includes(query))) return 2;
    if (words.every((w) => terms.some((t) => t.includes(w)))) return 3;
    return -1;
  };
  return items
    .map((item) => ({ item, score: rank(item) }))
    .filter((r) => r.score >= 0)
    .sort(
      (a, b) => a.score - b.score || a.item.name.length - b.item.name.length,
    )
    .map((r) => r.item);
}

type Props = {
  label: string;
  system?: string;
  items: Option[];
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
};
export function ClinicalCombobox({
  label,
  system,
  items,
  value,
  onChange,
  disabled,
}: Props) {
  const id = useId();
  const [input, setInput] = useState("");
  const filtered = useMemo(() => search(items, input), [items, input]);
  const selected = items.find((o) => o.value === value) ?? null;
  return (
    <div className="clinical-field">
      <label htmlFor={id}>
        {label}
        {system && <span aria-hidden="true">{system}</span>}
      </label>
      <Combobox.Root
        items={items}
        value={selected}
        disabled={disabled}
        autoHighlight
        itemToStringLabel={display}
        itemToStringValue={(o) => o.value}
        onValueChange={(o) => onChange(o?.value ?? "")}
        filteredItems={filtered}
        onOpenChange={(open) => {
          if (!open) setInput("");
        }}
        onInputValueChange={(text, details) =>
          setInput(details.reason === "input-change" ? text : "")
        }
      >
        <Combobox.InputGroup className="clinical-input">
          <Search size={15} aria-hidden="true" />
          <Combobox.Input
            id={id}
            aria-label={label}
            placeholder={system ? "Search by name or code" : "Search drugs"}
            onFocus={(e) => e.currentTarget.select()}
            onClick={(e) => {
              if (selected && e.currentTarget.value === display(selected))
                e.currentTarget.select();
            }}
          />
          <Tip side="top" text={"Clear " + label.toLowerCase()}>
            <Combobox.Clear aria-label={"Clear " + label}>
              <X size={14} />
            </Combobox.Clear>
          </Tip>
          <Tip side="top" text={"Show " + label.toLowerCase()}>
            <Combobox.Trigger aria-label={"Show " + label + " options"}>
              <ChevronDown size={16} />
            </Combobox.Trigger>
          </Tip>
        </Combobox.InputGroup>
        <Combobox.Portal>
          <Combobox.Positioner
            className="clinical-position"
            sideOffset={5}
            align="start"
          >
            <Combobox.Popup className="clinical-popup">
              <Combobox.Empty className="clinical-empty">
                No matches. Try another search.
              </Combobox.Empty>
              <Combobox.List className="clinical-list">
                {(o: Option) => (
                  <Combobox.Item
                    className="clinical-option"
                    key={o.value}
                    value={o}
                  >
                    <span>{o.name}</span>
                    {o.code && <small>{o.code}</small>}
                    <Combobox.ItemIndicator className="clinical-check">
                      <Check size={15} />
                    </Combobox.ItemIndicator>
                  </Combobox.Item>
                )}
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    </div>
  );
}
