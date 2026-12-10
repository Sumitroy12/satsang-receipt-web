import Icon from "./Icon";

export default function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand ${compact ? "brand-compact" : ""}`}>
      <span className="brand-mark">
        <Icon name="receipt" size={25} />
      </span>
      <span>
        <strong>Satsang</strong>
        <span className="brand-caption">Receipt register</span>
      </span>
    </div>
  );
}
