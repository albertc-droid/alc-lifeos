// What the split screen starts from when it's opened from somewhere (a receipt): kept in memory just long enough to open.
export interface SplitDraft {
  total: number | null; note: string; categoryId: string; date: string;
  items: { name: string; price: number }[];
  charges?: { name: string; amount: number }[];
}

let draft: SplitDraft | null = null;
export const setSplitDraft = (d: SplitDraft) => { draft = d; };
export const takeSplitDraft = () => { const d = draft; draft = null; return d; };
