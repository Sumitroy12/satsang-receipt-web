"use client";
import { useState } from "react";
import { saveHead } from "../../lib/data/db";
import { Head, headName } from "../../lib/data/types";
import { Str } from "../../lib/ui/strings";
import Icon from "../ui/Icon";
import { useStore } from "../store";
import SimpleHeader from "../ui/SimpleHeader";
import Sheet from "../ui/Sheet";

type Draft = { id: number; nameHi: string; nameBn: string; nameEn: string };
const blank: Draft = { id: 0, nameHi: "", nameBn: "", nameEn: "" };

export default function HeadsScreen() {
  const { heads, refreshHeads, settings } = useStore();
  const lang = settings.uiLang;
  const [editing, setEditing] = useState<Draft | null>(null);

  async function toggleActive(h: Head) {
    await saveHead({ ...h, active: !h.active });
    await refreshHeads();
  }

  async function onSave() {
    if (!editing || !editing.nameEn.trim()) return;
    const existing = heads.find((h) => h.id === editing.id);
    await saveHead({
      id: editing.id,
      nameHi: editing.nameHi.trim(),
      nameBn: editing.nameBn.trim(),
      nameEn: editing.nameEn.trim(),
      sort: existing?.sort ?? heads.length,
      active: existing?.active ?? true,
      quickAmounts: existing?.quickAmounts ?? "",
    });
    await refreshHeads();
    setEditing(null);
  }

  return (
    <>
      <SimpleHeader title={Str.headsManage.get(lang)} />
      <div className="screen-body">
        <div className="card">
          {heads.map((h) => (
            <div key={h.id} className="head-row" style={{ cursor: "default" }}>
              <button
                className="head-name"
                onClick={() =>
                  setEditing({
                    id: h.id,
                    nameHi: h.nameHi,
                    nameBn: h.nameBn,
                    nameEn: h.nameEn,
                  })
                }
              >
                {headName(h).get(lang)}
              </button>
              <button
                className={`switch ${h.active ? "on" : ""}`}
                role="switch"
                aria-checked={h.active}
                aria-label={`${headName(h).get(lang)} · ${Str.active.get(lang)}`}
                onClick={() => toggleActive(h)}
              >
                <span className="knob" />
              </button>
            </div>
          ))}
        </div>
        <button
          className="btn btn-primary"
          onClick={() => setEditing({ ...blank })}
        >
          <Icon name="plus" size={18} />
          {Str.addNew.get(lang)}
        </button>
      </div>
      {editing && (
        <Sheet
          title={editing.id ? Str.rename.get(lang) : Str.addNew.get(lang)}
          onClose={() => setEditing(null)}
        >
          <div className="field">
            <label htmlFor="heads-field-3">
              {Str.name.get(lang)} (English) *
            </label>
            <input
              id="heads-field-3"
              value={editing.nameEn}
              onChange={(e) =>
                setEditing({ ...editing, nameEn: e.target.value })
              }
            />
          </div>
          <div className="field">
            <label htmlFor="heads-field-1">
              {Str.name.get(lang)} (हिंदी)
            </label>
            <input
              id="heads-field-1"
              value={editing.nameHi}
              onChange={(e) =>
                setEditing({ ...editing, nameHi: e.target.value })
              }
            />
          </div>
          <div className="field">
            <label htmlFor="heads-field-2">{Str.name.get(lang)} (বাংলা)</label>
            <input
              id="heads-field-2"
              value={editing.nameBn}
              onChange={(e) =>
                setEditing({ ...editing, nameBn: e.target.value })
              }
            />
          </div>
          <button className="btn btn-primary" onClick={onSave}>
            {Str.save.get(lang)}
          </button>
        </Sheet>
      )}
    </>
  );
}
