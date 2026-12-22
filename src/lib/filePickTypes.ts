/** A file just chosen, before it is uploaded. `src` is a browser File on the website, a file address on phones. */
export interface Picked {
  name: string;
  size: number;
  mime: string;
  src: string | Blob;
}
