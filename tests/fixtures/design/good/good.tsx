export function Good({ onPick }: { onPick: () => void }) {
  return <button type="button" onClick={onPick} className="btn">Chọn</button>;
}
