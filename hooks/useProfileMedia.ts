import React from 'react';
import { Platform } from 'react-native';
import { uploadProfilePhoto, updateProfile, getMyProfile } from '../services/profileService';
import { notify } from '../screens/web/_actions';

function pickImageFile(): Promise<{ uri: string; name: string } | null> {
  if (Platform.OS !== 'web') return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      const ext = file.name.split('.').pop() || 'jpg';
      resolve({ uri: URL.createObjectURL(file), name: `${Date.now()}.${ext}` });
    };
    input.click();
  });
}

/** Loads the signed-in user's profile row and handles cover/gallery photo uploads for the web profile page. */
export function useProfileMedia(userId?: string) {
  const [coverUrl, setCoverUrl] = React.useState<string | null>(null);
  const [photos, setPhotos] = React.useState<string[]>([]);
  const [uploading, setUploading] = React.useState<'cover' | 'photo' | null>(null);
  const [profile, setProfile] = React.useState<any>(null);

  React.useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getMyProfile(userId).then((p: any) => {
      if (cancelled || !p) return;
      const prof = p.profile || p;
      setProfile(prof);
      setCoverUrl(prof?.cover_photo_url || null);
      const ph = prof?.photos;
      if (Array.isArray(ph)) setPhotos(ph);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [userId]);

  const onUploadCover = async () => {
    if (!userId || uploading) return;
    const picked = await pickImageFile();
    if (!picked) return;
    setUploading('cover');
    try {
      const url = await uploadProfilePhoto(userId, picked.uri, `cover-${picked.name}`);
      await updateProfile(userId, { cover_photo_url: url });
      setCoverUrl(url);
      notify('Cover photo updated');
    } catch (e: any) {
      notify(e?.message || 'Cover upload failed');
    } finally {
      setUploading(null);
    }
  };

  const onAddPhoto = async () => {
    if (!userId || uploading) return;
    const picked = await pickImageFile();
    if (!picked) return;
    setUploading('photo');
    try {
      const url = await uploadProfilePhoto(userId, picked.uri, picked.name);
      const next = [...photos, url];
      // updateProfile enforces 3+ photos minimum on save; only persist when safe.
      if (next.length >= 3) {
        await updateProfile(userId, { photos: next });
      }
      setPhotos(next);
      notify('Photo uploaded');
    } catch (e: any) {
      notify(e?.message || 'Photo upload failed');
    } finally {
      setUploading(null);
    }
  };

  return { profile, coverUrl, photos, uploading, onUploadCover, onAddPhoto };
}
