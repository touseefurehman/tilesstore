"use client";
import { useState } from "react";
import { WALK_IN } from "@/lib/types";

export type CustomerOption = { id: number; name: string; phone: string };
/** id null + a name = a new customer to save; id null + no name = walk-in. */
export type PickedCustomer = { id: number | null; name: string; phone: string };
export const NO_CUSTOMER: PickedCustomer = { id: null, name: "", phone: "" };

const MAX = 8;
const clean = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

export function CustomerPicker({ customers, value, onChange }: { customers: CustomerOption[]; value: PickedCustomer; onChange: (c: PickedCustomer) => void }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const q = clean(value.name);
  const digits = /^[\d\s()+.-]+$/.test(value.name) ? value.name.replace(/\D/g, "") : "";
  // once someone is picked, reopening the list shows everybody again
  const matches = customers
    .filter((c) => value.id !== null || !q || clean(c.name).includes(q) || (digits && c.phone.replace(/\D/g, "").includes(digits)))
    .slice(0, MAX);
  // a number typed in is a phone search, not a new customer's name
  const isNew = value.id === null && q !== "" && q !== WALK_IN.toLowerCase() && !(digits.length >= 3 && matches.length);

  function type(name: string) {
    // typing a saved customer's exact name selects them, so no duplicate is made
    const same = customers.find((c) => clean(c.name) === clean(name));
    onChange(same ? { ...same, name } : { id: null, name, phone: value.id === null ? value.phone : "" });
    setActive(-1);
    setOpen(true);
  }
  function pick(c: PickedCustomer) {
    onChange({ id: c.id, name: c.name, phone: c.phone });
    setOpen(false);
    setActive(-1);
  }
  function key(e: React.KeyboardEvent) {
    if (e.key === "Escape") return setOpen(false);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      if (matches.length) setActive((a) => (e.key === "ArrowDown" ? (a + 1) % matches.length : (a <= 0 ? matches.length : a) - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (open && matches[active]) pick(matches[active]);
      else setOpen(false);
    }
  }

  return (
    <div className="picker">
      <label htmlFor="customer">Customer (optional)</label>
      <div className="row">
        <input
          id="customer" role="combobox" aria-expanded={open} aria-controls="customer-list" aria-autocomplete="list"
          aria-activedescendant={open && matches[active] ? `customer-${matches[active].id}` : undefined}
          autoComplete="off" maxLength={200} placeholder="Walk-in — search name or phone, or type a new name"
          value={value.name} onChange={(e) => type(e.target.value)} onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={key}
        />
        {value.name && <button type="button" className="btn ghost sm" aria-label="Clear customer" onClick={() => pick(NO_CUSTOMER)}>✕</button>}
      </div>
      {open && (matches.length > 0 || isNew) && (
        // preventDefault keeps focus in the input so the click lands before the list closes
        <ul id="customer-list" role="listbox" className="picker-list" onMouseDown={(e) => e.preventDefault()}>
          {matches.map((c, i) => (
            <li key={c.id} id={`customer-${c.id}`} role="option" aria-selected={i === active} className={i === active ? "on" : ""} onMouseEnter={() => setActive(i)} onClick={() => pick(c)}>
              <span>{c.name}</span><small>{c.phone}</small>
            </li>
          ))}
          {isNew && <li role="option" aria-selected={false} onMouseEnter={() => setActive(-1)} onClick={() => setOpen(false)}><span>+ Add “{value.name.trim()}” as a new customer</span></li>}
        </ul>
      )}
      {value.id !== null && <span className="badge b-ok" style={{ marginTop: 6 }}>Existing customer</span>}
      {isNew && (
        <div style={{ marginTop: 6 }}>
          <span className="badge b-blue">New customer — saved with this sale</span>
          <input style={{ marginTop: 6 }} type="tel" maxLength={40} aria-label="New customer phone" placeholder="Phone (optional)" value={value.phone} onChange={(e) => onChange({ ...value, phone: e.target.value })} />
        </div>
      )}
    </div>
  );
}
