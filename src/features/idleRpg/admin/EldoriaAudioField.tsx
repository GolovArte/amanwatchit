import React, { useRef, useState } from 'react';
import { Loader2, Upload, Volume2, X } from 'lucide-react';
import { ApiError, api } from '../../../api/client';
import { playCustomAudioTrack } from '../../../idleRpg/soundEffects';
import { EDITOR_INPUT_CLASS, EDITOR_LABEL_CLASS } from './eldoriaEditorConstants';

interface EldoriaAudioFieldProps {
  value?: string;
  onChange: (nextUrl: string) => void;
  label?: string;
  placeholder?: string;
  compact?: boolean;
}

const MAX_AUDIO_SIZE_BYTES = 8 * 1024 * 1024;

export function EldoriaAudioField({
  value = '',
  onChange,
  label = 'Звуковая дорожка реплики (опционально)',
  placeholder = '/assets/... или загрузите .wav / .mp3 / .ogg',
  compact = false,
}: EldoriaAudioFieldProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const trimmedValue = value.trim();

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setUploadError(null);
    if (file.size > MAX_AUDIO_SIZE_BYTES) {
      setUploadError('Аудиофайл слишком большой (максимум 8 МБ).');
      return;
    }

    setIsUploading(true);
    try {
      const uploaded = await api.uploadIdleRpgAudio(file);
      onChange(uploaded.url);
    } catch (err) {
      if (err instanceof ApiError) {
        setUploadError(err.detail);
      } else {
        setUploadError('Не удалось загрузить аудиофайл.');
      }
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="space-y-1">
      {!compact ? (
        <label className={EDITOR_LABEL_CLASS}>{label}</label>
      ) : (
        <div className="text-[10px] font-medium text-[#9A968E]">{label}</div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <input
          type="text"
          value={value}
          onChange={(e) => {
            setUploadError(null);
            onChange(e.target.value);
          }}
          placeholder={placeholder}
          className={
            compact
              ? 'flex-1 min-w-[180px] rounded bg-[#0B0B0E] border border-white/[0.1] px-2 py-1 text-[11px] font-mono text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]'
              : `${EDITOR_INPUT_CLASS} flex-1 min-w-[200px] font-mono text-xs`
          }
        />

        <input
          ref={fileInputRef}
          type="file"
          accept=".wav,.mp3,.ogg,.webm,.m4a,.flac,audio/wav,audio/mpeg,audio/ogg,audio/webm,audio/mp4,audio/flac"
          onChange={handleFileChange}
          className="hidden"
        />

        <button
          type="button"
          disabled={isUploading}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#D4A853]/45 bg-[#241A14] hover:bg-[#31231A] disabled:opacity-50 text-[11px] font-medium text-[#FDE68A] whitespace-nowrap cursor-pointer"
          title="Загрузить аудиофайл (.wav, .mp3, .ogg, .webm, .m4a, .flac)"
        >
          {isUploading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Upload className="w-3.5 h-3.5" />
          )}
          <span>{isUploading ? 'Загрузка...' : 'Загрузить'}</span>
        </button>

        {trimmedValue && (
          <>
            <button
              type="button"
              onClick={() => playCustomAudioTrack(trimmedValue, { forceUnmuted: true })}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-white/[0.14] bg-white/[0.04] hover:bg-white/[0.08] text-[11px] text-[#F5F3EE] whitespace-nowrap cursor-pointer"
              title="Прослушать аудиодорожку"
            >
              <Volume2 className="w-3.5 h-3.5 text-[#D4A853]" />
              <span>Тест</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setUploadError(null);
                onChange('');
              }}
              className="p-1.5 rounded-md border border-white/[0.1] text-[#9A968E] hover:text-red-300 hover:border-red-400/30 cursor-pointer"
              title="Убрать аудиодорожку"
              aria-label="Убрать аудиодорожку"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </>
        )}
      </div>

      {uploadError && <p className="text-[11px] text-red-400">{uploadError}</p>}
    </div>
  );
}
