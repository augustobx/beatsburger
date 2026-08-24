"use server";

import fs from "fs";
import path from "path";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin-session";

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/svg+xml",
  "image/avif"
]);

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

function sanitizeFileName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9._-]/g, "");
}

/**
 * Sube uno o varios archivos a /public/uploads y los registra en la BD.
 */
export async function uploadMedia(formData: FormData) {
  await requireAdmin();

  try {
    const rawFiles = formData.getAll("files");
    const singleFile = formData.get("file");
    const files: File[] = [];

    if (rawFiles.length > 0) {
      for (const f of rawFiles) {
        if (f instanceof File && f.size > 0) files.push(f);
      }
    } else if (singleFile instanceof File && singleFile.size > 0) {
      files.push(singleFile);
    }

    if (files.length === 0) {
      return { success: false, error: "No se seleccionó ningún archivo válido para subir." };
    }

    const uploadsDir = path.join(process.cwd(), "public", "uploads");
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    const savedAssets = [];

    for (const file of files) {
      // Validar tipo de archivo
      if (!ALLOWED_MIME_TYPES.has(file.type.toLowerCase())) {
        return {
          success: false,
          error: `Formato de archivo no admitido (${file.name}). Se admiten JPG, PNG, WEBP, GIF, SVG y AVIF.`
        };
      }

      // Validar tamaño
      if (file.size > MAX_FILE_SIZE_BYTES) {
        return {
          success: false,
          error: `El archivo ${file.name} supera el límite de 10 MB permitido.`
        };
      }

      const bytes = await file.arrayBuffer();
      const buffer = Buffer.from(bytes);

      const timestamp = Date.now();
      const randomSuffix = Math.random().toString(36).substring(2, 7);
      const safeName = sanitizeFileName(file.name);
      const extension = path.extname(safeName) || ".jpg";
      const baseName = path.basename(safeName, extension);
      const filename = `${timestamp}_${randomSuffix}_${baseName}${extension}`;

      const filePath = path.join(uploadsDir, filename);
      await fs.promises.writeFile(filePath, buffer);

      const url = `/uploads/${filename}`;
      const asset = await prisma.mediaAsset.create({
        data: {
          name: file.name,
          filename,
          url,
          sizeBytes: file.size,
          mimeType: file.type || "image/jpeg"
        }
      });

      savedAssets.push(asset);
    }

    revalidatePath("/admin/media");
    revalidatePath("/admin/catalog");
    revalidatePath("/admin/settings");

    return {
      success: true,
      assets: savedAssets,
      primaryUrl: savedAssets[0]?.url
    };
  } catch (error: any) {
    console.error("Error al subir archivo:", error);
    return { success: false, error: error?.message || "Ocurrió un error al procesar la subida." };
  }
}

/**
 * Obtiene la lista completa de archivos multimedia, con soporte de búsqueda y auto-sincronización con archivos locales.
 */
export async function getMediaAssets(search?: string) {
  await requireAdmin();

  try {
    // 1. Sincronizar archivos existentes en public/uploads si no están en la BD
    const uploadsDir = path.join(process.cwd(), "public", "uploads");
    if (fs.existsSync(uploadsDir)) {
      const diskFiles = await fs.promises.readdir(uploadsDir);
      for (const file of diskFiles) {
        const ext = path.extname(file).toLowerCase();
        if ([".jpg", ".jpeg", ".png", ".webp", ".gif", ".svg", ".avif"].includes(ext)) {
          const exists = await prisma.mediaAsset.findUnique({ where: { filename: file } });
          if (!exists) {
            try {
              const stat = await fs.promises.stat(path.join(uploadsDir, file));
              const mimeMap: Record<string, string> = {
                ".jpg": "image/jpeg",
                ".jpeg": "image/jpeg",
                ".png": "image/png",
                ".webp": "image/webp",
                ".gif": "image/gif",
                ".svg": "image/svg+xml",
                ".avif": "image/avif"
              };
              await prisma.mediaAsset.create({
                data: {
                  name: file,
                  filename: file,
                  url: `/uploads/${file}`,
                  sizeBytes: stat.size,
                  mimeType: mimeMap[ext] || "image/jpeg"
                }
              });
            } catch (err) {
              // ignore stat errors
            }
          }
        }
      }
    }

    const where = search?.trim()
      ? {
          OR: [
            { name: { contains: search.trim() } },
            { filename: { contains: search.trim() } }
          ]
        }
      : undefined;

    const assets = await prisma.mediaAsset.findMany({
      where,
      orderBy: { createdAt: "desc" }
    });

    return { success: true, assets };
  } catch (error: any) {
    console.error("Error al obtener galería de medios:", error);
    return { success: false, error: error?.message || "Error al cargar la galería", assets: [] };
  }
}

/**
 * Elimina un recurso multimedia de la BD y del disco.
 */
export async function deleteMediaAsset(id: string) {
  await requireAdmin();

  try {
    const asset = await prisma.mediaAsset.findUnique({ where: { id } });
    if (!asset) {
      return { success: false, error: "El archivo no existe o ya fue eliminado." };
    }

    // Eliminar de disco
    const filePath = path.join(process.cwd(), "public", "uploads", asset.filename);
    if (fs.existsSync(filePath)) {
      try {
        await fs.promises.unlink(filePath);
      } catch (err) {
        console.warn("No se pudo borrar el archivo físico:", filePath, err);
      }
    }

    await prisma.mediaAsset.delete({ where: { id } });

    revalidatePath("/admin/media");
    revalidatePath("/admin/catalog");
    return { success: true };
  } catch (error: any) {
    console.error("Error al eliminar archivo:", error);
    return { success: false, error: error?.message || "Error al eliminar el archivo." };
  }
}
