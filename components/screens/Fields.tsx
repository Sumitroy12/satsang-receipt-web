"use client";
import { useState } from "react";
import { saveField } from "../../lib/data/db";
import { FieldDef, FieldType } from "../../lib/data/types";
import { Str } from "../../lib/ui/strings";
import Icon from "../ui/Icon";
import { useStore } from "../store";
import SimpleHeader from "../ui/SimpleHeader";
import Sheet from "../ui/Sheet";

type Draft = {
  id: number;
  labelHi: string;
  labelBn: string;
  labelEn: string;
  type: FieldType;
  options: string;
  required: boolean;
  onPdf: boolean;
  atSignature: boolean;
};
const blank: Draft = { id: 0, labelHi: "", labelBn: "", labelEn: "", type: "TEXT", options: "", required: false, onPdf: true, atSignature: false };

export default function FieldsScreen() {
  const { fields, refreshFields, settings } = useStore();
  const lang = settings.uiLang;
  const [editing, setEditing] = useState<Draft | null>(null);

  async function toggleActive(f: FieldDef) {
    await saveField({ ...f, active: !f.active });
    await refreshFields();
  }

  function openEdit(f: FieldDef) {
    setEditing({
      id: f.id,
      labelHi: f.labelHi,
      labelBn: f.labelBn,
      labelEn: f.labelEn,
      type: f.type,
      options: f.options,
      required: f.required,
      onPdf: f.onPdf,
      atSignature: f.atSignature,
    });
  }

  async function onSave() {
    if (!editing || !editing.labelHi.trim()) return;
    const existing = fields.find((f) => f.id === editing.id);
    await saveField({
      id: editing.id,
      labelHi: editing.labelHi.trim(),
      labelBn: editing.labelBn.trim(),
      labelEn: editing.labelEn.trim(),
      type: editing.type,
      options: editing.options,
      required: editing.required,
      onPdf: editing.onPdf,
      atSignature: editing.atSignature,
      sort: existing?.sort ?? fields.length,
      active: existing?.active ?? true,
    });
    await refreshFields();
    setEditing(null);
  }

  return (
    <>
      <SimpleHeader title={Str.fieldsManage.get(lang)} />
      <div className="screen-body">
        <div className="hint">{Str.fieldsHint.get(lang)}</div>
        <div className="card">
          {fields.map((f) => (
            <div key={f.id} className="head-row" style={{ cursor: "default" }}>
              <span className="head-name" onClick={() => openEdit(f)}>
                {f.labelHi || f.labelEn}
              </span>
              <button className={`switch ${f.active ? "on" : ""}`} onClick={() => toggleActive(f)}>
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
            <input value={editing.labelHi} onChange={(e) => setEditing({ ...editing, labelHi: e.target.value })} />
          </div>
          <div className="field">
            <label>{Str.name.get(lang)} (বাংলা)</label>
            <input value={editing.labelBn} onChange={(e) => setEditing({ ...editing, labelBn: e.target.value })} />
          </div>
          <div className="field">
            <label>{Str.name.get(lang)} (English)</label>
            <input value={editing.labelEn} onChange={(e) => setEditing({ ...editing, labelEn: e.target.value })} />
          </div>
          <div className="field">
            <label>Type</label>
            <select value={editing.type} onChange={(e) => setEditing({ ...editing, type: e.target.value as FieldType })}>
              <option value="TEXT">Text</option>
              <option value="NUMBER">Number</option>
              <option value="CHOICE">Choice</option>
            </select>
          </div>
          {editing.type === "CHOICE" && (
            <div className="field">
              <label>Options (comma separated)</label>
              <input value={editing.options} onChange={(e) => setEditing({ ...editing, options: e.target.value })} />
            </div>
          )}
          <div className="switch-row">
            <span>{Str.required.get(lang)}</span>
            <button className={`switch ${editing.required ? "on" : ""}`} onClick={() => setEditing({ ...editing, required: !editing.required })}>
              <span className="knob" />
            </button>
          </div>
          <div className="switch-row">
            <span>{Str.onReceipt.get(lang)}</span>
            <button className={`switch ${editing.onPdf ? "on" : ""}`} onClick={() => setEditing({ ...editing, onPdf: !editing.onPdf })}>
              <span className="knob" />
            </button>
          </div>
          <div className="switch-row">
            <span>{Str.atSignature.get(lang)}</span>
            <button className={`switch ${editing.atSignature ? "on" : ""}`} onClick={() => setEditing({ ...editing, atSignature: !editing.atSignature })}>
              <span className="knob" />
            </button>
          </div>
          <button className="btn btn-primary" onClick={onSave}>
            {Str.save.get(lang)}
          </button>
        </Sheet>
      )}
    </>
  );
}
