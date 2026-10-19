import { FormEvent, ReactNode, useState } from "react";
import { Icon } from "../Icon";
import { ThemedDatePicker } from "./ThemedDatePicker";

export type DialogField = {
  name: string;
  label: string;
  value?: string;
  placeholder?: string;
  type?: "text" | "textarea" | "date" | "time" | "datetime-local" | "select";
  options?: Array<{ value: string; label: string }>;
  required?: boolean;
  visibleWhen?: { name: string; value: string };
};

export function AppFormDialog({ title, description, fields, confirmLabel = "保存", danger = false, children, onSubmit, onClose }: {
  title: string;
  description?: string;
  fields?: DialogField[];
  confirmLabel?: string;
  danger?: boolean;
  children?: ReactNode;
  onSubmit: (values: Record<string, string>) => void;
  onClose: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries((fields ?? []).map((field) => [field.name, field.value ?? ""])));
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onSubmit(Object.fromEntries([...data.entries()].map(([key, value]) => [key, String(value)])));
  };
  return <div className="app-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <form className="app-dialog panel" onSubmit={submit} role="dialog" aria-modal="true" aria-label={title}>
      <header><div><span className="eyebrow">QUICK EDIT</span><h3>{title}</h3>{description && <p>{description}</p>}</div><button type="button" title="关闭" onClick={onClose}><Icon name="close" size={16} /></button></header>
      {fields && <div className="app-dialog-fields">{fields.filter((field) => !field.visibleWhen || values[field.visibleWhen.name] === field.visibleWhen.value).map((field, index) => <label key={field.name}><span>{field.label}</span>{field.type === "textarea" ? <textarea autoFocus={index === 0} name={field.name} value={values[field.name] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))} placeholder={field.placeholder} required={field.required} /> : field.type === "select" ? <select autoFocus={index === 0} name={field.name} value={values[field.name] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}>{field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select> : field.type === "date" ? <ThemedDatePicker name={field.name} ariaLabel={field.label} value={values[field.name] ?? ""} onChange={(date) => setValues((current) => ({ ...current, [field.name]: date }))} required={field.required} /> : <input autoFocus={index === 0} name={field.name} type={field.type ?? "text"} value={values[field.name] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))} placeholder={field.placeholder} required={field.required} />}</label>)}</div>}
      {children}
      <footer><button className="secondary-button" type="button" onClick={onClose}>取消</button><button className={danger ? "danger-button" : "primary-button"} type="submit">{confirmLabel}</button></footer>
    </form>
  </div>;
}

export function AppConfirmDialog({ title, description, confirmLabel = "确认", onConfirm, onClose }: { title: string; description?: string; confirmLabel?: string; onConfirm: () => void; onClose: () => void }) {
  return <AppFormDialog title={title} description={description} confirmLabel={confirmLabel} danger onSubmit={onConfirm} onClose={onClose} />;
}
