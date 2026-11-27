/**
 * Kompresi gambar client-side ramah struk & watermark kamera GPS.
 * - Memakai batas sisi terpanjang (bukan hanya lebar) agar foto portrait tetap proporsional.
 * - Kualitas 0.72 pada max 1280px menjaga teks struk & GPS tetap tajam sambil hemat kuota.
 * - Menormalisasi ekstensi menjadi .jpg dan menolak format tak didukung (mis. HEIC yg gagal decode).
 */
const ALLOWED_UPLOAD_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export async function compressClaimImage(
  file: File,
  maxDimension: number = 1280,
  quality: number = 0.72
): Promise<File> {
  const normalizedBaseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
  const targetName = `${normalizedBaseName}.jpg`;

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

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
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Browser gagal memproses gambar.'));
          return;
        }

        // Latar putih untuk PNG transparan sebelum diubah ke JPEG
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (blob) {
              resolve(new File([blob], targetName, { type: 'image/jpeg', lastModified: Date.now() }));
            } else {
              reject(new Error('Gagal mengompres gambar.'));
            }
          },
          'image/jpeg',
          quality
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Gagal memproses gambar.'));
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      if (ALLOWED_UPLOAD_TYPES.has(file.type)) {
        // Fallback aman hanya jika MIME memang didukung server upload
        resolve(file);
      } else {
        reject(
          new Error(
            'Format foto tidak didukung (misal HEIC). Silakan pilih foto berformat JPG, PNG, atau WebP.'
          )
        );
      }
    };

    img.src = objectUrl;
  });
}
