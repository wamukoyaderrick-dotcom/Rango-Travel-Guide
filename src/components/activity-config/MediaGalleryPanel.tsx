import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Star, Trash2, Video } from 'lucide-react';
import type { ActivityMediaItem, ActivityRecord } from '../../types';
import {
  addActivityMediaItem,
  clearActivityCoverImage,
  deleteActivityMediaItem,
  deleteUploadedServerFile,
  reorderActivityMedia,
  setFeaturedMediaItem,
  uploadActivityImageFile,
} from '../../lib/activityConfigService';
import { safeHttpUrl } from '../../lib/format';
import { GENERATED_IMAGES } from '../../lib/seedData';
import { SafeImage } from '../SafeImage';
import { Alert, Button, Input } from '../ui';

interface MediaGalleryPanelProps {
  activity: Pick<ActivityRecord, 'activityId' | 'supplierId' | 'supplierOwnerUid'>;
  media: ActivityMediaItem[];
  onChange: (next: ActivityMediaItem[]) => void;
  onFeaturedUrlChange?: (url: string) => void;
}

export function MediaGalleryPanel({
  activity,
  media,
  onChange,
  onFeaturedUrlChange,
}: MediaGalleryPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [captionInput, setCaptionInput] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError('');
    setNotice('');
    setUploading(true);
    const updated = [...media];
    const failures: string[] = [];
    let succeededCount = 0;

    try {
      for (const file of Array.from(files)) {
        let uploadedUrl = '';
        try {
          const uploaded = await uploadActivityImageFile(file);
          uploadedUrl = uploaded.url;
          const isFirst = updated.filter((m) => m.type === 'image').length === 0;
          const saved = await addActivityMediaItem(activity, {
            type: 'image',
            url: uploaded.url,
            caption: captionInput.trim() || file.name.replace(/\.[^.]+$/, ''),
            altText: captionInput.trim() || file.name,
            isFeatured: isFirst,
            sortOrder: updated.length,
            source: 'upload',
            mimeType: uploaded.mimeType,
            sizeBytes: uploaded.sizeBytes,
          });
          updated.push(saved);
          succeededCount += 1;
          if (isFirst && onFeaturedUrlChange) onFeaturedUrlChange(saved.url);
        } catch (err) {
          if (uploadedUrl) {
            await deleteUploadedServerFile(uploadedUrl);
          }
          const msg = err instanceof Error ? err.message : 'Upload failed.';
          failures.push(`${file.name}: ${msg}`);
        }
      }

      if (succeededCount > 0) {
        onChange(updated);
        setCaptionInput('');
        setNotice(`Uploaded ${succeededCount} image${succeededCount === 1 ? '' : 's'} successfully.`);
      }
      if (failures.length > 0) {
        setError(failures.join(' | '));
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAddImageUrl = async () => {
    const clean = safeHttpUrl(urlInput);
    if (!clean) {
      setError('Enter a valid https:// image URL or choose one of the curated presets.');
      return;
    }
    setError('');
    setNotice('');
    setUploading(true);
    try {
      const isFirst = media.filter((m) => m.type === 'image').length === 0;
      const saved = await addActivityMediaItem(activity, {
        type: 'image',
        url: clean,
        caption: captionInput.trim() || 'Gallery photo',
        altText: captionInput.trim() || 'Activity gallery image',
        isFeatured: isFirst,
        sortOrder: media.length,
        source: 'url',
      });
      onChange([...media, saved]);
      if (isFirst && onFeaturedUrlChange) onFeaturedUrlChange(saved.url);
      setUrlInput('');
      setCaptionInput('');
      setNotice('Image added to gallery.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add image URL.');
    } finally {
      setUploading(false);
    }
  };

  const handleAddVideoUrl = async () => {
    const clean = safeHttpUrl(videoUrlInput);
    if (!clean) {
      setError('Enter a valid https:// video URL (YouTube, Vimeo, or MP4).');
      return;
    }
    setError('');
    setNotice('');
    setUploading(true);
    try {
      const saved = await addActivityMediaItem(activity, {
        type: 'video',
        url: clean,
        caption: captionInput.trim() || 'Experience video',
        altText: captionInput.trim() || 'Activity video',
        isFeatured: false,
        sortOrder: media.length,
        source: 'url',
      });
      onChange([...media, saved]);
      setVideoUrlInput('');
      setCaptionInput('');
      setNotice('Video link added to gallery.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add video URL.');
    } finally {
      setUploading(false);
    }
  };

  const handleSetFeatured = async (item: ActivityMediaItem) => {
    setError('');
    try {
      await setFeaturedMediaItem(activity.activityId, media, item.mediaId);
      const next = media.map((m) => ({ ...m, isFeatured: m.mediaId === item.mediaId }));
      onChange(next);
      if (item.type === 'image' && onFeaturedUrlChange) onFeaturedUrlChange(item.url);
      setNotice('Featured cover image updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update featured image.');
    }
  };

  const handleDelete = async (item: ActivityMediaItem) => {
    setError('');
    setNotice('');
    try {
      await deleteActivityMediaItem(item);
      let next = media.filter((m) => m.mediaId !== item.mediaId);
      if (item.isFeatured && item.type === 'image') {
        const replacement = next.find((m) => m.type === 'image');
        if (replacement) {
          await setFeaturedMediaItem(activity.activityId, next, replacement.mediaId);
          next = next.map((m) => ({ ...m, isFeatured: m.mediaId === replacement.mediaId }));
          onFeaturedUrlChange?.(replacement.url);
          setNotice('Media item removed. Next image promoted as cover.');
        } else {
          await clearActivityCoverImage(activity.activityId);
          onFeaturedUrlChange?.('');
          setNotice('Cover image removed. Upload a new cover photo before publishing.');
        }
      } else {
        setNotice('Media item removed.');
      }
      onChange(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete media.');
    }
  };

  const handleMove = async (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= media.length) return;
    const copy = [...media];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    const reindexed = copy.map((m, i) => ({ ...m, sortOrder: i }));
    onChange(reindexed);
    try {
      await reorderActivityMedia(reindexed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save new order.');
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <Alert tone="error" onDismiss={() => setError('')}>
          {error}
        </Alert>
      )}
      {notice && (
        <Alert tone="success" onDismiss={() => setNotice('')}>
          {notice}
        </Alert>
      )}

      {/* Real file upload box (click or drag-and-drop) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!uploading) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (!uploading) handleFileUpload(e.dataTransfer.files);
        }}
        className={`border border-dashed rounded-[6px] p-6 text-center space-y-3 transition-colors ${
          isDragging
            ? 'border-rtg-primary bg-rtg-accent-soft'
            : 'border-rtg-border-strong bg-rtg-surface-muted'
        }`}
      >
        <ImagePlus className="w-6 h-6 text-rtg-accent mx-auto" strokeWidth={1.5} aria-hidden="true" />
        <div>
          <p className="text-xs font-semibold text-rtg-text">
            Drag &amp; drop photos here or choose files from your computer
          </p>
          <p className="text-[11px] text-rtg-text-muted mt-0.5">
            JPG, PNG, WebP, or GIF · Max 5 MB per file · First image becomes your cover photo
          </p>
        </div>
        <div className="max-w-sm mx-auto space-y-2">
          <Input
            aria-label="Optional caption for uploaded media"
            value={captionInput}
            onChange={(e) => setCaptionInput(e.target.value)}
            placeholder="Optional caption for uploaded media"
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            onChange={(e) => handleFileUpload(e.target.files)}
            className="hidden"
          />
          <Button
            loading={uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? 'Uploading…' : 'Choose Image Files'}
          </Button>
        </div>
      </div>

      {/* Add image/video by URL + curated quick picks */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-white border border-[#e5dfd3] p-4 space-y-2">
          <label className="block text-xs font-semibold text-[#1e293b]">Add image by HTTPS URL</label>
          <div className="flex gap-2">
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://..."
              className="flex-1 px-3 py-1.5 border border-[#e5dfd3] text-xs"
            />
            <button
              type="button"
              disabled={uploading || !urlInput.trim()}
              onClick={handleAddImageUrl}
              className="px-3 py-1.5 border border-[#1e293b] text-xs font-medium text-[#1e293b] hover:bg-[#f7f5f0] disabled:opacity-50"
            >
              Add
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {Object.entries(GENERATED_IMAGES).map(([key, path]) => (
              <button
                key={key}
                type="button"
                onClick={() => setUrlInput(path)}
                className="text-[11px] px-2 py-0.5 border border-[#e5dfd3] text-[#555e6b] hover:text-[#1e293b] hover:border-[#8b6d43]"
              >
                {key}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white border border-[#e5dfd3] p-4 space-y-2">
          <label className="text-xs font-semibold text-[#1e293b] inline-flex items-center gap-1.5">
            <Video className="w-3.5 h-3.5 text-[#8b6d43]" />
            Add video URL (YouTube / Vimeo / MP4)
          </label>
          <div className="flex gap-2">
            <input
              type="url"
              value={videoUrlInput}
              onChange={(e) => setVideoUrlInput(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="flex-1 px-3 py-1.5 border border-[#e5dfd3] text-xs"
            />
            <button
              type="button"
              disabled={uploading || !videoUrlInput.trim()}
              onClick={handleAddVideoUrl}
              className="px-3 py-1.5 border border-[#1e293b] text-xs font-medium text-[#1e293b] hover:bg-[#f7f5f0] disabled:opacity-50"
            >
              Add Video
            </button>
          </div>
        </div>
      </div>

      {/* Gallery Grid */}
      {media.length === 0 ? (
        <div className="border border-[#e5dfd3] bg-white p-8 text-center text-xs text-[#555e6b]">
          No photos or videos in this activity gallery yet.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {media.map((item, idx) => (
            <div key={item.mediaId} className="bg-white border border-[#e5dfd3] flex flex-col">
              <div className="relative aspect-[4/3] bg-[#efeae0] overflow-hidden">
                {item.type === 'image' ? (
                  <SafeImage
                    src={item.url}
                    alt={item.altText || item.caption || 'Activity photo'}
                    fallbackLabel="Image"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-[#0f172a] text-white">
                    <Video className="w-7 h-7 text-[#e5dfd3] mb-2" />
                    <p className="text-xs font-medium truncate max-w-full">{item.caption || 'Video'}</p>
                    <p className="text-[10px] text-white/60 truncate max-w-full mt-1">{item.url}</p>
                  </div>
                )}
                {item.isFeatured && (
                  <span className="absolute top-2 left-2 bg-[#1e293b] text-white text-[10px] px-2 py-0.5 font-medium">
                    Featured Cover
                  </span>
                )}
              </div>
              <div className="p-3 space-y-2 mt-auto">
                <p className="text-xs font-medium text-[#1e293b] truncate">
                  {item.caption || (item.type === 'video' ? 'Video link' : 'Photo')}
                </p>
                <p className="text-[10px] text-[#555e6b] font-mono">
                  #{idx + 1} · {item.source === 'upload' ? 'Uploaded file' : 'URL'}
                  {item.sizeBytes ? ` · ${(item.sizeBytes / 1024).toFixed(0)} KB` : ''}
                </p>
                <div className="flex items-center justify-between gap-1 pt-1 border-t border-[#e5dfd3]">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, -1)}
                      className="p-1 text-[#555e6b] hover:text-[#1e293b] disabled:opacity-30"
                      title="Move earlier"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === media.length - 1}
                      onClick={() => handleMove(idx, 1)}
                      className="p-1 text-[#555e6b] hover:text-[#1e293b] disabled:opacity-30"
                      title="Move later"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    {item.type === 'image' && !item.isFeatured && (
                      <button
                        type="button"
                        onClick={() => handleSetFeatured(item)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-[#8b6d43] hover:underline"
                      >
                        <Star className="w-3 h-3" />
                        Set cover
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    className="p-1 text-[#b91c1c] hover:bg-[#fef2f2]"
                    title="Delete media"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
