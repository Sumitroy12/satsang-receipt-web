"use client";
import { useState } from "react";
import { saveHead } from "../../lib/data/db";
import { Head } from "../../lib/data/types";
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
    if (!editing || !editing.nameHi.trim()) return;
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
              <span className="head-name" onClick={() => setEditing({ id: h.id, nameHi: h.nameHi, nameBn: h.nameBn, nameEn: h.nameEn })}>
                {h.nameHi || h.nameEn}
              </span>
              <button className={`switch ${h.active ? "on" : ""}`} onClick={() => toggleActive(h)}>
                <span className="knob" />
              </button>
            </div>
          ))}
        </div>
        <button className="btn btn-primary" onClick={() => setEditing({ ...blank })}>
          <Icon name="plus" size={18} />
          {Str.addNew.get(lang)}
        </button>
      </div>
      {editing && (
        <Sheet title={editing.id ? Str.rename.get(lang) : Str.addNew.get(lang)} onClose={() => setEditing(null)}>
          <div className="field">
            <label>{Str.name.get(lang)} (हिंदी) *</label>
            <input value={editing.nameHi} onChange={(e) => setEditing({ ...editing, nameHi: e.target.value })} />
          </div>
          <div className="field">
            <label>{Str.name.get(lang)} (বাংলা)</label>
            <input value={editing.nameBn} onChange={(e) => setEditing({ ...editing, nameBn: e.target.value })} />
          </div>
          <div className="field">
            <label>{Str.name.get(lang)} (English)</label>
            <input value={editing.nameEn} onChange={(e) => setEditing({ ...editing, nameEn: e.target.value })} />
          </div>
          <button className="btn btn-primary" onClick={onSave}>
            {Str.save.get(lang)}
          </button>
        </Sheet>
      )}
    </>
  );
}
