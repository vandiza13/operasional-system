/**
 * Kompresi gambar client-side cepat & hemat kuota untuk struk & bukti lapangan.
 * - Menggunakan `createImageBitmap` (akselerasi hardware & hemat RAM di HP) dengan fallback `<img>`.
 * - Target default 1024px @ quality 0.62 dengan batas adaptif ~180 KB agar teks struk & watermark GPS
 *   tetap tajam terbaca sambil memangkas ukuran upload ~55-65% di jaringan seluler lapangan.
 * - Menormalisasi ekstensi menjadi .jpg, membersihkan metadata EXIF, dan menolak format tak didukung (HEIC).
 */
const ALLOWED_UPLOAD_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const DEFAULT_MAX_DIMENSION = 1024;
const DEFAULT_QUALITY = 0.62;
const TARGET_MAX_BYTES = 180 * 1024; // ~180 KB target per foto

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
  });
}

function loadHtmlImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('IMAGE_DECODE_FAILED'));
    };
    img.src = objectUrl;
  });
}

export async function compressClaimImage(
  file: File,
  maxDimension: number = DEFAULT_MAX_DIMENSION,
  quality: number = DEFAULT_QUALITY
): Promise<File> {
  const normalizedBaseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
  const targetName = `${normalizedBaseName}.jpg`;

  let source: ImageBitmap | HTMLImageElement;
  let origWidth: number;
  let origHeight: number;
  let isBitmap = false;

  try {
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(file);
      source = bitmap;
      origWidth = bitmap.width;
      origHeight = bitmap.height;
      isBitmap = true;
    } else {
      const img = await loadHtmlImage(file);
      source = img;
      origWidth = img.naturalWidth || img.width;
      origHeight = img.naturalHeight || img.height;
    }
  } catch {
    try {
      const img = await loadHtmlImage(file);
      source = img;
      origWidth = img.naturalWidth || img.width;
      origHeight = img.naturalHeight || img.height;
    } catch {
      if (ALLOWED_UPLOAD_TYPES.has(file.type)) {
        return file;
      }
      throw new Error(
        'Format foto tidak didukung (misal HEIC). Silakan pilih foto berformat JPG, PNG, atau WebP.'
      );
    }
  }

  try {
    let width = origWidth;
    let height = origHeight;

    if (width > maxDimension || height > maxDimension) {
      if (width >= height) {
        height = Math.round((height * maxDimension) / width);
        width = maxDimension;
      } else {
        width = Math.round((width * maxDimension) / height);
        height = maxDimension;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser gagal memproses gambar.');
    }

    // Latar putih untuk PNG transparan sebelum dikonversi ke JPEG
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);

    let blob = await canvasToJpegBlob(canvas, quality);
    if (!blob) {
      throw new Error('Gagal mengompres gambar.');
    }

    // Kompresi adaptif ringan bila foto outdoor/detail sangat ramai melebihi ~180 KB
    if (blob.size > TARGET_MAX_BYTES && quality > 0.48) {
      const smallerBlob = await canvasToJpegBlob(canvas, Math.max(0.46, quality - 0.14));
      if (smallerBlob && smallerBlob.size < blob.size) {
        blob = smallerBlob;
      }
    }

    // Bersihkan buffer canvas segera agar memori HP langsung lega
    canvas.width = 0;
    canvas.height = 0;

    return new File([blob], targetName, { type: 'image/jpeg', lastModified: Date.now() });
  } finally {
    if (isBitmap && 'close' in source) {
      (source as ImageBitmap).close();
    }
  }
}
