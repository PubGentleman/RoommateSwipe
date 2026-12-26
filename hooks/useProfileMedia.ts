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

  const reload = React.useCallback(() => {
    if (!userId) return Promise.resolve();
    return getMyProfile(userId).then((p: any) => {
      if (!p) return;
      // getMyProfile returns { user, profile }. A missing profile row must not fall back to that wrapper
      // (it has no budget / photos), and an uploaded photo may live only on users.avatar_url.
      const prof = p.profile ?? null;
      const userRow = p.user ?? null;
      const merged = prof ? { ...prof, preferred_neighborhoods: (Array.isArray(prof.preferred_neighborhoods) && prof.preferred_neighborhoods.length) ? prof.preferred_neighborhoods : (userRow?.preferred_neighborhoods ?? prof.preferred_neighborhoods) } : null;
      setProfile(merged);
      setCoverUrl(prof?.cover_photo_url || null);
      const ph = Array.isArray(prof?.photos) ? prof.photos.filter((x: unknown) => typeof x === 'string' && x) : [];
      if (ph.length) setPhotos(ph);
      else if (typeof userRow?.avatar_url === 'string' && userRow.avatar_url.trim()) setPhotos([userRow.avatar_url.trim()]);
      else setPhotos([]);
    }).catch(() => {});
  }, [userId]);

  React.useEffect(() => {
    void reload();
  }, [reload]);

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
      // One photo is enough to save (Errol, Dec 2 2026). Every upload is persisted, so nothing disappears on reload.
      await updateProfile(userId, { photos: next });
      setPhotos(next);
      notify('Photo uploaded');
    } catch (e: any) {
      notify(e?.message || 'Photo upload failed');
    } finally {
      setUploading(null);
    }
  };

  return { profile, coverUrl, photos, uploading, onUploadCover, onAddPhoto, reload };
}
