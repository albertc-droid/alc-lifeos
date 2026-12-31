/** A file just chosen, before it is uploaded. `src` is a browser File on the website, a file address on phones. */
export interface Picked {
  name: string;
  size: number;
  mime: string;
  src: string | Blob;
  /** Phones: `src` is the picker's own spare copy, so Buddy may move it instead of copying it again */
  temp?: boolean;
}
