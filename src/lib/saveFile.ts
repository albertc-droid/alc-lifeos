// Website: save a file the browser's own way (a download).
export type Saved = 'saved' | 'cancelled';

export async function saveFile(name: string, mime: string, text: string): Promise<Saved> {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'saved';
}
