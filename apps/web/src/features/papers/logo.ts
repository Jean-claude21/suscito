const MOST = 600;

/** Any picture the browser can read, as one a document can hold, no larger than it needs. */
export async function asLogo(file: File): Promise<File> {
  const image = new Image();
  image.src = await written(file);
  await image.decode();
  // A drawing without a size of its own gets one.
  const [width, height] = [image.naturalWidth || MOST, image.naturalHeight || MOST];
  const by = MOST / Math.max(width, height);
  // Only a drawing grows without losing anything.
  const scale = file.type === 'image/svg+xml' ? by : Math.min(by, 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'));
  if (!blob) throw new Error('not_a_picture');
  return new File([blob], 'logo.png', { type: 'image/png' });
}

/** In letters: the page may read a picture so, and from no other place than its own. */
const written = (file: File) =>
  new Promise<string>((ok, fail) => {
    const reader = new FileReader();
    reader.onload = () => ok(String(reader.result));
    reader.onerror = () => fail(new Error('not_a_picture'));
    reader.readAsDataURL(file);
  });
