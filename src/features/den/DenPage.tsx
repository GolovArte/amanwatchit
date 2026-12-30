import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpFromLine,
  ArrowUpToLine,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Flame,
  Frame,
  Home,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Minus,
  Move,
  Plus,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { api, ApiError } from '../../api/client';
import { useToast } from '../../components/Layout';
import { useAuth } from '../../hooks/useAuth';
import {
  DEN_FRAME_STYLES,
  DEN_FRAME_STYLE_LABELS,
  type DenFrameStyle,
  type DenWallAvailableItemDTO,
  type DenWallPlacementDTO,
} from '../../types';
import { resolveShopItemIconUrl } from '../shop/shopItemIcons';
import { PixelHeroSprite } from '../idleRpg/PixelSprites';
import { useEldoriaPortal } from '../idleRpg/EldoriaPortalTransition';
import { ProfilePage } from '../profile/ProfilePage';
import {
  DEN_BASE_HEIGHT_PX,
  DEN_BASE_WIDTH_PX,
  DEN_FIREBOX_CENTER_FROM_BOTTOM_PX,
  DEN_WALL_BOTTOM_OFFSET_PX,
  DEN_WALL_TOP_OFFSET_PX,
  DenArmchairForeground,
  DenFireplaceWallBackdrop,
  getDenTotalHeightPx,
} from './DenRoomScene';
import { DenMascotOverlay } from './DenMascotOverlay';
import type {
  DenMascotReactionEvent,
  DenMascotReactionPayload,
} from './denMascotLogic';

const MIN_X_PERCENT = 2;
const MAX_X_PERCENT = 98;
const MIN_WIDTH_PERCENT = 8;
const MAX_WIDTH_PERCENT = 55;
const MAX_CUSTOM_DEN_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_CUSTOM_DEN_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
]);

function extractImageFileFromClipboardData(clipboardData: DataTransfer | null): File | null {
  if (!clipboardData) return null;
  for (const item of Array.from(clipboardData.items ?? [])) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  for (const file of Array.from(clipboardData.files ?? [])) {
    if (file.type.startsWith('image/')) {
      return file;
    }
  }
  return null;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function roundTwo(val: number): number {
  return Math.round(val * 100) / 100;
}

function getFrameOuterClasses(frameStyle: DenFrameStyle): string {
  switch (frameStyle) {
    case 'gold':
      return 'p-1.5 sm:p-2 rounded-[3px] bg-gradient-to-br from-[#ECC774] via-[#A97E35] to-[#5C4015] shadow-[0_14px_28px_rgba(0,0,0,0.72),0_2px_6px_rgba(0,0,0,0.55)] ring-1 ring-[#F7DC94]/35';
    case 'wood':
      return 'p-1.5 sm:p-2 rounded-[3px] bg-gradient-to-br from-[#784C2C] via-[#4A2B16] to-[#261409] shadow-[0_14px_28px_rgba(0,0,0,0.72),0_2px_6px_rgba(0,0,0,0.55)] ring-1 ring-[#9C6942]/35';
    case 'none':
    default:
      return 'rounded-[2px] shadow-[0_14px_26px_rgba(0,0,0,0.68)]';
  }
}

function getFrameInnerClasses(frameStyle: DenFrameStyle): string {
  switch (frameStyle) {
    case 'gold':
      return 'p-[2px] bg-[#19120C] rounded-[1px]';
    case 'wood':
      return 'p-[2px] bg-[#140D09] rounded-[1px]';
    case 'none':
    default:
      return '';
  }
}

interface DragState {
  placementId: number;
  pointerId: number;
  offsetXPercent: number;
  offsetYPercent: number;
  xPercent: number;
  yPercent: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  hasMoved: boolean;
}

function WallArtworkImage({
  iconKey,
  iconUrl,
  alt,
  className = 'block w-full h-auto select-none pointer-events-none',
  style,
  onAspectRatio,
}: {
  iconKey: string;
  iconUrl: string | null;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  onAspectRatio?: (ratio: number) => void;
}) {
  const src = resolveShopItemIconUrl(iconKey, iconUrl);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const onAspectRatioRef = useRef(onAspectRatio);
  onAspectRatioRef.current = onAspectRatio;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  useEffect(() => {
    const report = onAspectRatioRef.current;
    if (!report) return;
    if (!src || failed) {
      report(1);
      return;
    }
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      report(img.naturalWidth / img.naturalHeight);
    }
  }, [src, failed]);

  if (!src || failed) {
    return (
      <div className="w-full aspect-square bg-[#1E1713] flex items-center justify-center text-[#9A968E] p-3">
        <ImageIcon className="w-6 h-6 opacity-60" />
      </div>
    );
  }

  return (
    <img
      ref={imgRef}
      src={src}
      alt={alt}
      draggable={false}
      style={style}
      onLoad={(e) => {
        if (onAspectRatio) {
          const { naturalWidth, naturalHeight } = e.currentTarget;
          if (naturalWidth > 0 && naturalHeight > 0) {
            onAspectRatio(naturalWidth / naturalHeight);
          }
        }
      }}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function DenPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const { isDiving, isTransitioning, denArrivalPhase, startEldoriaPortal } = useEldoriaPortal();
  const isZoomedInHearth = isDiving || denArrivalPhase === 'inside_hearth';
  const isPortalCameraActive = isDiving || denArrivalPhase !== 'none';

  const stageRef = useRef<HTMLDivElement | null>(null);
  const wallRef = useRef<HTMLDivElement | null>(null);
  const collectionSectionRef = useRef<HTMLElement | null>(null);
  const [viewedUserId, setViewedUserId] = useState<number | null>(null);
  const [isEditingWall, setIsEditingWall] = useState(false);
  const [selectedPlacementId, setSelectedPlacementId] = useState<number | null>(null);
  const [previewPlacement, setPreviewPlacement] = useState<DenWallPlacementDTO | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [draftPosById, setDraftPosById] = useState<Record<number, { x: number; y: number }>>({});
  const [draftWidthById, setDraftWidthById] = useState<Record<number, number>>({});
  const [addingItemId, setAddingItemId] = useState<string | null>(null);
  const [wallSize, setWallSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const [ownTrayHeight, setOwnTrayHeight] = useState<number>(280);
  const [aspectRatioByArtKey, setAspectRatioByArtKey] = useState<Record<string, number>>({});
  const [uploadingPlacementId, setUploadingPlacementId] = useState<number | null>(null);
  const [isDraggingPlacementImage, setIsDraggingPlacementImage] = useState(false);
  const placementImageInputRef = useRef<HTMLInputElement | null>(null);
  const lightboxImageInputRef = useRef<HTMLInputElement | null>(null);
  const [hangCustomModalItem, setHangCustomModalItem] = useState<DenWallAvailableItemDTO | null>(null);
  const [hangCustomImageUrl, setHangCustomImageUrl] = useState<string | null>(null);
  const [hangCustomFrameStyle, setHangCustomFrameStyle] = useState<DenFrameStyle>('gold');
  const [isUploadingModalImage, setIsUploadingModalImage] = useState(false);
  const [isDraggingModalImage, setIsDraggingModalImage] = useState(false);
  const modalImageInputRef = useRef<HTMLInputElement | null>(null);
  const mascotEventSeqRef = useRef(0);
  const [mascotReactionEvent, setMascotReactionEvent] = useState<DenMascotReactionEvent | null>(
    null
  );
  const emitMascotReaction = useCallback((payload: DenMascotReactionPayload) => {
    setMascotReactionEvent({
      ...payload,
      seq: ++mascotEventSeqRef.current,
    });
  }, []);

  useEffect(() => {
    const el = wallRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      setWallSize((prev) =>
        Math.abs(prev.width - rect.width) > 0.5 || Math.abs(prev.height - rect.height) > 0.5
          ? { width: rect.width, height: rect.height }
          : prev
      );
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const activeUserId = viewedUserId ?? user?.id ?? null;
  const isViewingOwnDen = activeUserId === null || activeUserId === user?.id;

  useEffect(() => {
    if (!isViewingOwnDen) return;
    const el = collectionSectionRef.current;
    if (!el) return;

    const syncHeight = () => {
      const nextHeight = Math.round(el.getBoundingClientRect().height);
      if (nextHeight > 0) {
        setOwnTrayHeight((prev) => (Math.abs(prev - nextHeight) > 1 ? nextHeight : prev));
      }
    };

    syncHeight();
    const observer = new ResizeObserver(syncHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isViewingOwnDen]);

  const location = useLocation();

  useEffect(() => {
    if (location.hash !== '#profile') return;
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById('profile');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [location.hash]);

  const playersQuery = useQuery({
    queryKey: ['den-players'],
    queryFn: api.getDenPlayers,
  });

  const ownDenQuery = useQuery({
    queryKey: ['den-state'],
    queryFn: api.getDenState,
    enabled: Boolean(user),
  });

  const visitedDenQuery = useQuery({
    queryKey: ['den-player-state', activeUserId],
    queryFn: () => api.getPlayerDenState(activeUserId!),
    enabled: !isViewingOwnDen && activeUserId !== null,
  });

  const players = playersQuery.data ?? [];
  const activeDenQuery = isViewingOwnDen ? ownDenQuery : visitedDenQuery;
  const placements = activeDenQuery.data?.placements ?? [];
  const availableItems = isViewingOwnDen ? (ownDenQuery.data?.available_items ?? []) : [];
  const denHero = activeDenQuery.data?.rpg_hero ?? null;
  const wallSegments = Math.max(1, activeDenQuery.data?.wall_segments ?? 1);
  const maxWallSegments = Math.max(1, activeDenQuery.data?.max_wall_segments ?? 4);

  const totalHeightPx = getDenTotalHeightPx(wallSegments);
  const baseRoomHeightPct = (DEN_BASE_HEIGHT_PX / totalHeightPx) * 100;
  const hearthOriginYPct =
    ((totalHeightPx - DEN_FIREBOX_CENTER_FROM_BOTTOM_PX) / totalHeightPx) * 100;
  const wallTopPct = (DEN_WALL_TOP_OFFSET_PX / totalHeightPx) * 100;
  const wallBottomPct = (DEN_WALL_BOTTOM_OFFSET_PX / totalHeightPx) * 100;
  const minYPercent = Math.max(0.5, roundTwo(5 / wallSegments));
  const maxYPercent = roundTwo(100 - minYPercent);

  const hasPaintingOnTopSegment = useMemo(() => {
    if (placements.length === 0) return false;
    if (wallSegments <= 1) return true;
    const topSegmentThreshold = 100 / wallSegments + 0.5;
    return placements.some((p) => p.y_percent <= topSegmentThreshold);
  }, [placements, wallSegments]);

  const canExpandWall =
    isViewingOwnDen &&
    isEditingWall &&
    wallSegments < maxWallSegments &&
    hasPaintingOnTopSegment;

  const handleStartAdventure = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (isTransitioning) return;
    const stageEl = stageRef.current;
    if (stageEl) {
      const rect = stageEl.getBoundingClientRect();
      startEldoriaPortal({
        xPx: rect.left + rect.width * 0.5,
        yPx: rect.top + rect.height * (hearthOriginYPct / 100),
      });
    } else {
      startEldoriaPortal();
    }
  };

  const viewedOwnerUsername = isViewingOwnDen
    ? (user?.username ?? 'гость')
    : (visitedDenQuery.data?.owner.username ??
      players.find((p) => p.id === activeUserId)?.username ??
      'игрока');

  const currentPlayerIndex = useMemo(
    () => players.findIndex((p) => p.id === activeUserId),
    [players, activeUserId]
  );

  const handleSelectRoom = (nextUserId: number) => {
    const isOwn = nextUserId === user?.id;
    setViewedUserId(isOwn ? null : nextUserId);
    setIsEditingWall(false);
    setSelectedPlacementId(null);
    setDragState(null);
    setDraftPosById({});
    setDraftWidthById({});
    setPreviewPlacement(null);
  };

  const handleCycleRoom = (delta: -1 | 1) => {
    if (players.length <= 1) return;
    const baseIdx = currentPlayerIndex >= 0 ? currentPlayerIndex : 0;
    const nextIdx = (baseIdx + delta + players.length) % players.length;
    handleSelectRoom(players[nextIdx].id);
  };

  const selectedPlacement = useMemo(
    () => placements.find((p) => p.id === selectedPlacementId) ?? null,
    [placements, selectedPlacementId]
  );

  // Clear stale selection if item was removed
  useEffect(() => {
    if (selectedPlacementId !== null && !placements.some((p) => p.id === selectedPlacementId)) {
      setSelectedPlacementId(null);
    }
  }, [placements, selectedPlacementId]);

  // Close lightbox or custom-hang modal on Escape
  useEffect(() => {
    if (!previewPlacement && !hangCustomModalItem) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (hangCustomModalItem) {
          setHangCustomModalItem(null);
          setHangCustomImageUrl(null);
        } else if (previewPlacement) {
          setPreviewPlacement(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewPlacement, hangCustomModalItem]);

  const globalDenMutationSeqRef = useRef(0);
  const lastAppliedDenSeqRef = useRef(0);
  const posMutationSeqRef = useRef<Map<number, number>>(new Map());
  const widthMutationSeqRef = useRef<Map<number, number>>(new Map());

  const maxPlacementZ = useMemo(
    () => placements.reduce((max, p) => Math.max(max, p.z_index), 0),
    [placements]
  );

  const addMutation = useMutation({
    mutationFn: api.addDenWallPlacement,
    onMutate: () => ({ seq: ++globalDenMutationSeqRef.current }),
    onSuccess: (nextState, variables, context) => {
      const seq = context?.seq ?? ++globalDenMutationSeqRef.current;
      if (seq >= lastAppliedDenSeqRef.current) {
        lastAppliedDenSeqRef.current = seq;
        queryClient.setQueryData(['den-state'], nextState);
      }
      queryClient.invalidateQueries({ queryKey: ['den-players'] });
      const newest = nextState.placements
        .filter((p) => p.item_id === variables.item_id)
        .sort((a, b) => b.id - a.id)[0];
      setIsEditingWall(true);
      if (newest) {
        setSelectedPlacementId(newest.id);
      }
      setHangCustomModalItem(null);
      setHangCustomImageUrl(null);
      emitMascotReaction({
        type: 'painting_added',
        placementId: newest?.id ?? null,
        itemName: newest?.item_name,
        hasCustomImage: Boolean(variables.custom_image_url),
      });
      notify(
        variables.custom_image_url
          ? 'Картина «Перевёртыш» с вашей картинкой повешена над камином.'
          : 'Картина повешена над камином.',
        'success'
      );
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось повесить картину.', 'error');
    },
    onSettled: () => {
      setAddingItemId(null);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      placementId,
      updates,
    }: {
      placementId: number;
      seq: number;
      updates: {
        x_percent?: number;
        y_percent?: number;
        width_percent?: number;
        frame_style?: DenFrameStyle;
        bring_to_front?: boolean;
        custom_image_url?: string | null;
      };
    }) => api.updateDenWallPlacement(placementId, updates),
    onSuccess: (nextState, variables) => {
      if (variables.seq >= lastAppliedDenSeqRef.current) {
        lastAppliedDenSeqRef.current = variables.seq;
        queryClient.setQueryData(['den-state'], nextState);
        setPreviewPlacement((prev) => {
          if (!prev || prev.id !== variables.placementId) return prev;
          return nextState.placements.find((p) => p.id === variables.placementId) ?? prev;
        });
      }
      if (variables.updates.frame_style) {
        emitMascotReaction({
          type: 'frame_change',
          placementId: variables.placementId,
          frameStyle: variables.updates.frame_style,
        });
      }
      if (variables.updates.custom_image_url !== undefined) {
        if (variables.updates.custom_image_url) {
          emitMascotReaction({
            type: 'custom_image_uploaded',
            placementId: variables.placementId,
          });
        }
        notify(
          variables.updates.custom_image_url
            ? 'Картинка на «Перевёртыше» обновлена.'
            : 'Пользовательская картинка сброшена.',
          'success'
        );
      }
    },
    onError: (err, variables) => {
      if (variables.seq >= globalDenMutationSeqRef.current) {
        queryClient.invalidateQueries({ queryKey: ['den-state'] });
      }
      notify(err instanceof ApiError ? err.detail : 'Не удалось обновить картину.', 'error');
    },
    onSettled: (_data, _err, variables) => {
      if (
        variables.updates.width_percent !== undefined &&
        widthMutationSeqRef.current.get(variables.placementId) === variables.seq
      ) {
        setDraftWidthById((prev) => {
          if (!(variables.placementId in prev)) return prev;
          const copy = { ...prev };
          delete copy[variables.placementId];
          return copy;
        });
      }
      if (
        (variables.updates.x_percent !== undefined || variables.updates.y_percent !== undefined) &&
        posMutationSeqRef.current.get(variables.placementId) === variables.seq
      ) {
        setDraftPosById((prev) => {
          if (!(variables.placementId in prev)) return prev;
          const copy = { ...prev };
          delete copy[variables.placementId];
          return copy;
        });
      }
    },
  });

  const mutatePlacement = useCallback(
    (
      placementId: number,
      updates: {
        x_percent?: number;
        y_percent?: number;
        width_percent?: number;
        frame_style?: DenFrameStyle;
        bring_to_front?: boolean;
        custom_image_url?: string | null;
      }
    ) => {
      const seq = ++globalDenMutationSeqRef.current;
      if (updates.x_percent !== undefined || updates.y_percent !== undefined) {
        posMutationSeqRef.current.set(placementId, seq);
      }
      if (updates.width_percent !== undefined) {
        widthMutationSeqRef.current.set(placementId, seq);
      }
      updateMutation.mutate({ placementId, updates, seq });
    },
    [updateMutation]
  );

  const removeMutation = useMutation({
    mutationFn: api.removeDenWallPlacement,
    onMutate: () => ({ seq: ++globalDenMutationSeqRef.current }),
    onSuccess: (nextState, placementId, context) => {
      const seq = context?.seq ?? ++globalDenMutationSeqRef.current;
      if (seq >= lastAppliedDenSeqRef.current) {
        lastAppliedDenSeqRef.current = seq;
        queryClient.setQueryData(['den-state'], nextState);
      }
      queryClient.invalidateQueries({ queryKey: ['den-players'] });
      if (selectedPlacementId === placementId) {
        setSelectedPlacementId(null);
      }
      if (previewPlacement?.id === placementId) {
        setPreviewPlacement(null);
      }
      emitMascotReaction({
        type: 'painting_removed',
        placementId,
      });
      notify('Картина снята со стены.', 'success');
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось снять картину.', 'error');
    },
  });

  const expandWallMutation = useMutation({
    mutationFn: api.expandDenWall,
    onMutate: () => ({ seq: ++globalDenMutationSeqRef.current }),
    onSuccess: (nextState, _vars, context) => {
      const seq = context?.seq ?? ++globalDenMutationSeqRef.current;
      if (seq >= lastAppliedDenSeqRef.current) {
        lastAppliedDenSeqRef.current = seq;
        queryClient.setQueryData(['den-state'], nextState);
      }
      queryClient.invalidateQueries({ queryKey: ['den-players'] });
      emitMascotReaction({
        type: 'wall_expanded',
        wallSegments: nextState.wall_segments,
      });
      notify(
        `Стена надстроена вверх! Сегментов: ${nextState.wall_segments} из ${nextState.max_wall_segments}.`,
        'success'
      );
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось добавить сегмент стены.', 'error');
    },
  });

  const validateAndUploadDenFile = useCallback(
    async (file: File): Promise<string | null> => {
      if (file.type && !ALLOWED_CUSTOM_DEN_IMAGE_MIME_TYPES.has(file.type)) {
        notify('Поддерживаются только изображения PNG, JPEG, WebP, GIF или AVIF.', 'error');
        return null;
      }
      if (file.size > MAX_CUSTOM_DEN_IMAGE_BYTES) {
        notify('Размер изображения превышает лимит 5 МБ.', 'error');
        return null;
      }
      try {
        const uploaded = await api.uploadDenImage(file);
        return uploaded.url;
      } catch (err) {
        notify(
          err instanceof ApiError ? err.detail : 'Не удалось загрузить изображение.',
          'error'
        );
        return null;
      }
    },
    [notify]
  );

  const handleUploadImageForPlacement = useCallback(
    async (placementId: number, file: File) => {
      if (uploadingPlacementId !== null) return;
      setUploadingPlacementId(placementId);
      try {
        const url = await validateAndUploadDenFile(file);
        if (url) {
          mutatePlacement(placementId, { custom_image_url: url });
        }
      } finally {
        setUploadingPlacementId(null);
      }
    },
    [uploadingPlacementId, validateAndUploadDenFile, mutatePlacement]
  );

  const handleUploadImageForHangModal = useCallback(
    async (file: File) => {
      if (isUploadingModalImage) return;
      setIsUploadingModalImage(true);
      try {
        const url = await validateAndUploadDenFile(file);
        if (url) {
          setHangCustomImageUrl(url);
          notify('Картинка загружена! Нажмите «Повесить на стену».', 'success');
        }
      } finally {
        setIsUploadingModalImage(false);
      }
    },
    [isUploadingModalImage, validateAndUploadDenFile, notify]
  );

  const readImageFromClipboard = useCallback(async (): Promise<File | null> => {
    if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      notify('Нажмите Ctrl+V, чтобы вставить изображение из буфера обмена.', 'info');
      return null;
    }
    try {
      const clipboardItems = await navigator.clipboard.read();
      for (const item of clipboardItems) {
        const imageMime = item.types.find((type) => type.startsWith('image/'));
        if (imageMime) {
          const blob = await item.getType(imageMime);
          const ext = imageMime.split('/')[1] || 'png';
          return new File([blob], `den-painting.${ext}`, { type: imageMime });
        }
      }
      notify('В буфере обмена не найдена картинка. Скопируйте изображение и повторите.', 'info');
      return null;
    } catch {
      notify('Нажмите Ctrl+V, чтобы вставить изображение из буфера обмена.', 'info');
      return null;
    }
  }, [notify]);

  // Allow Ctrl+V paste when the custom-hang modal is open OR when a shapeshifter placement is selected
  useEffect(() => {
    const canPasteToModal = Boolean(hangCustomModalItem);
    const canPasteToSelected =
      !canPasteToModal &&
      isViewingOwnDen &&
      isEditingWall &&
      Boolean(selectedPlacement?.supports_custom_image);
    const canPasteToLightbox =
      !canPasteToModal &&
      !canPasteToSelected &&
      isViewingOwnDen &&
      Boolean(previewPlacement?.supports_custom_image);

    if (!canPasteToModal && !canPasteToSelected && !canPasteToLightbox) return;

    const handleWindowPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      const file = extractImageFileFromClipboardData(event.clipboardData);
      if (!file) return;
      event.preventDefault();
      if (canPasteToModal) {
        void handleUploadImageForHangModal(file);
      } else if (canPasteToSelected && selectedPlacement) {
        void handleUploadImageForPlacement(selectedPlacement.id, file);
      } else if (canPasteToLightbox && previewPlacement) {
        void handleUploadImageForPlacement(previewPlacement.id, file);
      }
    };

    window.addEventListener('paste', handleWindowPaste);
    return () => window.removeEventListener('paste', handleWindowPaste);
  }, [
    hangCustomModalItem,
    isViewingOwnDen,
    isEditingWall,
    selectedPlacement,
    previewPlacement,
    handleUploadImageForHangModal,
    handleUploadImageForPlacement,
  ]);

  const handleHangItem = (item: DenWallAvailableItemDTO) => {
    if (item.supports_custom_image) {
      setHangCustomModalItem(item);
      setHangCustomImageUrl(null);
      setHangCustomFrameStyle('gold');
      return;
    }
    setAddingItemId(item.item_id);
    addMutation.mutate({ item_id: item.item_id, frame_style: 'gold' });
  };

  const handleConfirmHangCustomModal = (customImageUrl: string | null) => {
    if (!hangCustomModalItem) return;
    setAddingItemId(hangCustomModalItem.item_id);
    addMutation.mutate({
      item_id: hangCustomModalItem.item_id,
      frame_style: hangCustomFrameStyle,
      custom_image_url: customImageUrl,
    });
  };

  const handlePlacementPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    placement: DenWallPlacementDTO,
    renderedX: number,
    renderedY: number,
    bounds: { minX: number; maxX: number; minY: number; maxY: number }
  ) => {
    if (!isEditingWall) {
      return;
    }
    if (e.button !== 0 && e.pointerType === 'mouse') {
      return;
    }
    const wallEl = wallRef.current;
    if (!wallEl) return;

    e.preventDefault();
    e.stopPropagation();

    const rect = wallEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const pointerXPercent = ((e.clientX - rect.left) / rect.width) * 100;
    const pointerYPercent = ((e.clientY - rect.top) / rect.height) * 100;

    const clampedMinX = Math.max(MIN_X_PERCENT, bounds.minX);
    const clampedMaxX = Math.min(MAX_X_PERCENT, bounds.maxX);
    const effectiveMinX = Math.min(clampedMinX, clampedMaxX);
    const effectiveMaxX = Math.max(clampedMinX, clampedMaxX);

    const clampedMinY = Math.max(minYPercent, bounds.minY);
    const clampedMaxY = Math.min(maxYPercent, bounds.maxY);
    const effectiveMinY = Math.min(clampedMinY, clampedMaxY);
    const effectiveMaxY = Math.max(clampedMinY, clampedMaxY);

    setSelectedPlacementId(placement.id);
    posMutationSeqRef.current.set(placement.id, ++globalDenMutationSeqRef.current);
    e.currentTarget.setPointerCapture(e.pointerId);

    setDragState({
      placementId: placement.id,
      pointerId: e.pointerId,
      offsetXPercent: renderedX - pointerXPercent,
      offsetYPercent: renderedY - pointerYPercent,
      xPercent: renderedX,
      yPercent: renderedY,
      minX: effectiveMinX,
      maxX: effectiveMaxX,
      minY: effectiveMinY,
      maxY: effectiveMaxY,
      hasMoved: false,
    });
  };

  const handlePlacementPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const wallEl = wallRef.current;
    if (!wallEl) return;

    const rect = wallEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const pointerXPercent = ((e.clientX - rect.left) / rect.width) * 100;
    const pointerYPercent = ((e.clientY - rect.top) / rect.height) * 100;

    const nextX = roundTwo(clamp(pointerXPercent + dragState.offsetXPercent, dragState.minX, dragState.maxX));
    const nextY = roundTwo(clamp(pointerYPercent + dragState.offsetYPercent, dragState.minY, dragState.maxY));

    const moved =
      dragState.hasMoved ||
      Math.abs(nextX - dragState.xPercent) > 0.25 ||
      Math.abs(nextY - dragState.yPercent) > 0.25;

    setDragState((prev) =>
      prev
        ? {
            ...prev,
            xPercent: nextX,
            yPercent: nextY,
            hasMoved: moved,
          }
        : null
    );
  };

  const handlePlacementPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const finished = dragState;
    setDragState(null);

    if (finished.hasMoved) {
      setDraftPosById((prev) => ({
        ...prev,
        [finished.placementId]: { x: finished.xPercent, y: finished.yPercent },
      }));
      mutatePlacement(finished.placementId, {
        x_percent: finished.xPercent,
        y_percent: finished.yPercent,
      });
    }
  };

  const commitWidth = (placementId: number, widthValue: number) => {
    const clamped = roundTwo(clamp(widthValue, MIN_WIDTH_PERCENT, MAX_WIDTH_PERCENT));
    setDraftWidthById((prev) => ({ ...prev, [placementId]: clamped }));
    mutatePlacement(placementId, { width_percent: clamped });
  };

  const commitDraftWidthIfDirty = (placement: DenWallPlacementDTO, rawValue: number) => {
    if (!(placement.id in draftWidthById)) return;
    const clamped = roundTwo(clamp(rawValue, MIN_WIDTH_PERCENT, MAX_WIDTH_PERCENT));
    if (Math.abs(clamped - placement.width_percent) < 0.01) {
      setDraftWidthById((prev) => {
        const copy = { ...prev };
        delete copy[placement.id];
        return copy;
      });
      return;
    }
    commitWidth(placement.id, clamped);
  };

  const selectedWidth = selectedPlacement
    ? (draftWidthById[selectedPlacement.id] ?? selectedPlacement.width_percent)
    : 22;

  return (
    <div className="space-y-6 pb-8">
      {/* Greeting Header & Player Room Switcher */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5 min-w-0 flex-1 lg:min-h-[86px] flex flex-col justify-end">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#F5F3EE] truncate">
            {isViewingOwnDen ? (
              <>
                Добро пожаловать в Берлогу,{' '}
                <span className="text-[#D4A853]">{viewedOwnerUsername}</span>
              </>
            ) : (
              <>
                Берлога игрока{' '}
                <span className="text-[#D4A853]">{viewedOwnerUsername}</span>
              </>
            )}
          </h1>
          <p className="text-sm text-[#9A968E] max-w-2xl min-h-[2.5rem] line-clamp-2">
            {isViewingOwnDen
              ? 'Уютное место у камина: здесь можно развесить коллекционные картины на стене и отправиться через пламя очага в Элдорию.'
              : `Вы в гостях у ${viewedOwnerUsername} — нажмите на любую картину на стене, чтобы рассмотреть её поближе.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Player Room Switcher */}
          {players.length > 0 && (
            <div className="inline-flex items-center h-10 rounded-lg border border-white/15 bg-[#141419]/85 px-1 gap-1 shrink-0">
              <button
                type="button"
                onClick={() => handleCycleRoom(-1)}
                disabled={players.length <= 1}
                aria-label="Предыдущая комната игрока"
                title="Предыдущий игрок"
                className="p-1.5 rounded-md text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] disabled:opacity-35 transition-colors cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <label className="inline-flex items-center gap-1.5 px-1.5 text-xs text-[#9A968E] shrink-0">
                <Users className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                <select
                  aria-label="Выбрать Берлогу игрока"
                  value={activeUserId ?? ''}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    if (Number.isInteger(id) && id > 0) {
                      handleSelectRoom(id);
                    }
                  }}
                  className="bg-transparent text-sm font-medium text-[#F5F3EE] focus:outline-none cursor-pointer pr-1 w-[152px] truncate"
                >
                  {players.map((player) => (
                    <option
                      key={player.id}
                      value={player.id}
                      className="bg-[#141419] text-[#F5F3EE]"
                    >
                      {player.is_current_user ? 'Моя Берлога' : player.username}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={() => handleCycleRoom(1)}
                disabled={players.length <= 1}
                aria-label="Следующая комната игрока"
                title="Следующий игрок"
                className="p-1.5 rounded-md text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] disabled:opacity-35 transition-colors cursor-pointer shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {isViewingOwnDen ? (
            <button
              type="button"
              onClick={() => {
                setIsEditingWall((prev) => {
                  const next = !prev;
                  if (!next) {
                    setSelectedPlacementId(null);
                    setDragState(null);
                  }
                  return next;
                });
              }}
              className={`inline-flex items-center justify-center gap-2 w-[196px] h-10 px-4 rounded-lg border text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isEditingWall
                  ? 'border-[#D4A853] bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E]'
                  : 'border-white/15 bg-[#141419]/80 hover:border-[#D4A853]/55 hover:text-[#D4A853] text-[#F5F3EE]'
              }`}
            >
              {isEditingWall ? (
                <>
                  <Check className="w-4 h-4 shrink-0" />
                  <span>Готово</span>
                </>
              ) : (
                <>
                  <Move className="w-4 h-4 shrink-0" />
                  <span>Подвигать картины</span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (user?.id) {
                  handleSelectRoom(user.id);
                } else {
                  setViewedUserId(null);
                }
              }}
              className="inline-flex items-center justify-center gap-2 w-[196px] h-10 px-4 rounded-lg border border-[#D4A853] bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Home className="w-4 h-4 shrink-0" />
              <span>В свою Берлогу</span>
            </button>
          )}
        </div>
      </section>

      {/* Cozy Fireside Room Stage */}
      <section className="space-y-3">
        <div
          ref={stageRef}
          style={{ aspectRatio: `${DEN_BASE_WIDTH_PX} / ${totalHeightPx}` }}
          className="relative w-full rounded-2xl border border-[#D4A853]/20 bg-[#140E0B] overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.65)]"
          onClick={() => {
            if (isEditingWall) {
              setSelectedPlacementId(null);
            }
          }}
        >
          {/* Animated camera wrapper that dives into or pulls back out of the fireplace hearth */}
          <div
            className="absolute inset-0 will-change-transform"
            style={{
              transformOrigin: `50% ${hearthOriginYPct.toFixed(4)}%`,
              transform: isZoomedInHearth ? 'scale(5.4)' : 'scale(1)',
              filter: isZoomedInHearth ? 'brightness(1.55) saturate(1.3)' : 'none',
              transition: isDiving
                ? 'transform 880ms cubic-bezier(0.55, 0.04, 0.85, 0.22), filter 880ms ease-in'
                : denArrivalPhase === 'pulling_out'
                  ? 'transform 940ms cubic-bezier(0.16, 1, 0.3, 1), filter 860ms ease-out'
                  : 'none',
            }}
          >
            {/* Layer 1: Castle Hall Fireplace & Expandable Seamless Stone Wall Scene */}
            <DenFireplaceWallBackdrop wallSegments={wallSegments} />

            {/* Layer 2: Expanded Interactive Gallery Wall Area spanning all stone wall segments */}
          <div
            ref={wallRef}
            style={{
              top: `${wallTopPct}%`,
              bottom: `${wallBottomPct}%`,
            }}
            className={`absolute left-[5%] right-[5%] z-10 [container-type:size] transition-colors ${
              isViewingOwnDen && isEditingWall
                ? 'rounded-lg border border-dashed border-[#D4A853]/45 bg-[#D4A853]/[0.03]'
                : ''
            }`}
          >
            {/* Faint editing guidelines between segments (hidden in view mode so wall stays 100% seamless) */}
            {isViewingOwnDen &&
              isEditingWall &&
              wallSegments > 1 &&
              Array.from({ length: wallSegments - 1 }).map((_, idx) => (
                <div
                  key={idx}
                  aria-hidden="true"
                  style={{ top: `${((idx + 1) / wallSegments) * 100}%` }}
                  className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[#D4A853]/20"
                />
              ))}

            {/* Floating "Add Wall Segment" action at top of wall while editing (unlocked once top segment has a painting) */}
            {canExpandWall && (
              <div
                style={{ zIndex: maxPlacementZ + 20 }}
                className="absolute top-2.5 left-1/2 -translate-x-1/2 pointer-events-auto"
              >
                <button
                  type="button"
                  disabled={expandWallMutation.isPending}
                  onClick={(e) => {
                    e.stopPropagation();
                    expandWallMutation.mutate();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#D4A853]/70 bg-[#14100C]/90 hover:bg-[#231B12] text-[#F7DC94] hover:text-[#FFF3CF] text-xs font-semibold shadow-[0_8px_24px_rgba(0,0,0,0.75)] backdrop-blur-sm transition-all whitespace-nowrap cursor-pointer disabled:opacity-55"
                >
                  <ArrowUpFromLine className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                  <span>
                    {expandWallMutation.isPending
                      ? 'Надстраиваем стену...'
                      : `Добавить сегмент стены (${wallSegments}/${maxWallSegments})`}
                  </span>
                </button>
              </div>
            )}
            {activeDenQuery.isLoading ? (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="rounded-xl bg-[#120D0A]/75 backdrop-blur-sm border border-[#D4A853]/20 px-4 py-2.5 text-xs text-[#F5F3EE]/90 shadow-lg">
                  Заходим в Берлогу...
                </div>
              </div>
            ) : activeDenQuery.isError ? (
              <div className="absolute inset-0 flex items-center justify-center px-4 pointer-events-none">
                <div className="rounded-xl bg-[#120D0A]/80 backdrop-blur-sm border border-red-400/30 px-4 py-3 text-xs text-red-200 shadow-lg">
                  Не удалось загрузить эту Берлогу.
                </div>
              </div>
            ) : placements.length === 0 ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 pointer-events-none">
                <div className="pointer-events-auto max-w-sm rounded-xl bg-[#120D0A]/70 backdrop-blur-sm border border-[#D4A853]/20 px-4 py-3.5 space-y-2.5 shadow-xl">
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-[#F5F3EE]/95">
                      {isViewingOwnDen
                        ? 'Стена над камином пока свободна'
                        : `В Берлоге ${viewedOwnerUsername} пока нет картин`}
                    </p>
                    <p className="text-xs text-[#9A968E]">
                      {isViewingOwnDen
                        ? availableItems.length > 0
                          ? 'Выберите картину из коллекции ниже, чтобы повесить её здесь.'
                          : 'Коллекционные предметы с отметкой «на стену» из магазина можно вешать здесь.'
                        : 'Когда владелец украсит стену коллекционными картинами, они появятся здесь.'}
                    </p>
                  </div>
                  {isViewingOwnDen && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        collectionSectionRef.current?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'start',
                        });
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span>Разместить картину</span>
                    </button>
                  )}
                </div>
              </div>
            ) : null}

            {placements.map((placement) => {
              const isDraggingThis = dragState?.placementId === placement.id;
              const isSelected = isEditingWall && selectedPlacementId === placement.id;
              const draftPos = draftPosById[placement.id];
              const posX = isDraggingThis ? dragState.xPercent : (draftPos?.x ?? placement.x_percent);
              const posY = isDraggingThis ? dragState.yPercent : (draftPos?.y ?? placement.y_percent);
              const widthPct = draftWidthById[placement.id] ?? placement.width_percent;

              const effectiveIconUrl = placement.custom_image_url ?? placement.icon_url;
              const artKey = `${placement.icon_key}::${effectiveIconUrl ?? ''}`;
              const ratio = aspectRatioByArtKey[artKey];
              const hasFrame = placement.frame_style !== 'none';
              // Account for frame borders/padding (p-1.5/p-2 + inner 2px) and the top brass hook pin
              const framePadHorizontalPx = hasFrame ? (wallSize.width >= 640 ? 20 : 16) : 0;
              const framePadVerticalPx = hasFrame ? (wallSize.width >= 640 ? 28 : 24) : 8;

              let fittedWidthCss: string = `${widthPct}%`;
              let renderedX = posX;
              let renderedY = posY;
              let dragBounds = {
                minX: MIN_X_PERCENT,
                maxX: MAX_X_PERCENT,
                minY: minYPercent,
                maxY: maxYPercent,
              };

              if (wallSize.width > 0 && wallSize.height > 0 && ratio && ratio > 0) {
                const DEFAULT_WIDTH_PCT = 22;
                const BASE_WALL_HEIGHT_FACTOR = 0.94;
                const MAX_OVERSIZE_HEIGHT_FACTOR = 1.28;
                // Keep artwork sizing anchored to a single wall segment height so adding segments never enlarges paintings
                const singleSegmentHeightPx = wallSize.height / wallSegments;

                const maxFitImgHeightPx = Math.max(
                  20,
                  singleSegmentHeightPx * BASE_WALL_HEIGHT_FACTOR - framePadVerticalPx
                );
                const maxOversizeImgHeightPx = Math.max(
                  24,
                  singleSegmentHeightPx * MAX_OVERSIZE_HEIGHT_FACTOR - framePadVerticalPx
                );

                const fitTotalWidthPx = maxFitImgHeightPx * ratio + framePadHorizontalPx;
                const oversizeTotalWidthPx = maxOversizeImgHeightPx * ratio + framePadHorizontalPx;
                const defaultTotalWidthPx = (DEFAULT_WIDTH_PCT / 100) * wallSize.width;
                const desiredTotalWidthPx = (widthPct / 100) * wallSize.width;

                let finalTotalWidthPx: number;
                if (fitTotalWidthPx < defaultTotalWidthPx) {
                  // Tall artwork: auto-fit cleanly inside one segment height at default (22%), shrink smoothly below 22%,
                  // and allow controlled enlargement up to 128% segment height as slider moves 22% -> 55%.
                  if (widthPct <= DEFAULT_WIDTH_PCT) {
                    const downT = clamp(
                      (widthPct - MIN_WIDTH_PERCENT) / (DEFAULT_WIDTH_PCT - MIN_WIDTH_PERCENT),
                      0,
                      1
                    );
                    const minTallWidthPx = Math.max(
                      framePadHorizontalPx + 16,
                      Math.min(fitTotalWidthPx * 0.48, (MIN_WIDTH_PERCENT / 100) * wallSize.width)
                    );
                    finalTotalWidthPx = minTallWidthPx + downT * (fitTotalWidthPx - minTallWidthPx);
                  } else {
                    const upT = clamp(
                      (widthPct - DEFAULT_WIDTH_PCT) / (MAX_WIDTH_PERCENT - DEFAULT_WIDTH_PCT),
                      0,
                      1
                    );
                    finalTotalWidthPx =
                      fitTotalWidthPx + upT * (oversizeTotalWidthPx - fitTotalWidthPx);
                  }
                } else {
                  // Normal / wide artwork: respect slider width directly, capping height gently at 128% of a segment height
                  finalTotalWidthPx = Math.min(desiredTotalWidthPx, oversizeTotalWidthPx);
                }

                const finalImgWidthPx = Math.max(12, finalTotalWidthPx - framePadHorizontalPx);
                const finalTotalHeightPx = finalImgWidthPx / ratio + framePadVerticalPx;

                fittedWidthCss = `${roundTwo((finalTotalWidthPx / wallSize.width) * 100)}%`;

                // Keep artworks inside the unified wall bounds; allow slight controlled overhang only on 1-segment oversized art
                const halfWidthPct = (finalTotalWidthPx / 2 / wallSize.width) * 100;
                const halfHeightPct = (finalTotalHeightPx / 2 / wallSize.height) * 100;
                const minX = Math.min(50, halfWidthPct + 0.5);
                const maxX = Math.max(50, 100 - halfWidthPct - 0.5);
                const edgePadPct = 1 / wallSegments;
                let minY: number;
                let maxY: number;
                if (halfHeightPct <= 50 - edgePadPct) {
                  minY = halfHeightPct + edgePadPct;
                  maxY = 100 - halfHeightPct - edgePadPct;
                } else {
                  const overflowPct = halfHeightPct - (50 - edgePadPct);
                  minY = Math.min(50, halfHeightPct - Math.min(10, overflowPct * 0.7));
                  maxY = Math.max(50, 100 - halfHeightPct + Math.min(28, overflowPct * 1.9));
                }
                renderedX = clamp(posX, minX, maxX);
                renderedY = clamp(posY, minY, maxY);
                dragBounds = { minX, maxX, minY, maxY };
              }

              return (
                <div
                  key={placement.id}
                  data-den-placement-id={placement.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${placement.item_name}${isEditingWall ? ' — перетащите для перемещения' : ' — открыть просмотр'}`}
                  onPointerDown={(e) =>
                    handlePlacementPointerDown(e, placement, renderedX, renderedY, dragBounds)
                  }
                  onPointerMove={handlePlacementPointerMove}
                  onPointerUp={handlePlacementPointerUp}
                  onPointerCancel={handlePlacementPointerUp}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isEditingWall) {
                      setSelectedPlacementId(placement.id);
                    } else {
                      setPreviewPlacement(placement);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      if (isEditingWall) {
                        setSelectedPlacementId(placement.id);
                      } else {
                        setPreviewPlacement(placement);
                      }
                    }
                  }}
                  style={{
                    left: `${renderedX}%`,
                    top: `${renderedY}%`,
                    width: fittedWidthCss,
                    zIndex: isDraggingThis ? maxPlacementZ + 10 : placement.z_index,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className={`group absolute select-none transition-shadow ${
                    isEditingWall
                      ? 'touch-none cursor-grab active:cursor-grabbing'
                      : 'cursor-pointer hover:brightness-105'
                  } ${
                    isSelected
                      ? 'outline-2 outline-offset-4 outline-[#D4A853] rounded-sm'
                      : ''
                  }`}
                >
                  {/* Subtle brass hook pin above hung art */}
                  <div
                    aria-hidden="true"
                    className="mx-auto mb-0.5 w-1.5 h-1.5 rounded-full bg-[#D4A853]/70 shadow-[0_1px_2px_rgba(0,0,0,0.8)]"
                  />

                  {/* Frame container — preserves natural aspect ratio and auto-scales tall artworks to wall height */}
                  <div className={getFrameOuterClasses(placement.frame_style)}>
                    <div className={getFrameInnerClasses(placement.frame_style)}>
                      <WallArtworkImage
                        iconKey={placement.icon_key}
                        iconUrl={effectiveIconUrl}
                        alt={placement.item_name}
                        style={{ maxHeight: `calc(${roundTwo(128 / wallSegments)}cqh - 20px)` }}
                        className="block w-full h-auto object-contain select-none pointer-events-none"
                        onAspectRatio={(nextRatio) => {
                          setAspectRatioByArtKey((prev) =>
                            prev[artKey] && Math.abs(prev[artKey] - nextRatio) < 0.001
                              ? prev
                              : { ...prev, [artKey]: nextRatio }
                          );
                        }}
                      />
                    </div>
                  </div>

                  {/* Subtle hint in edit mode for a shapeshifter painting that still has no custom picture */}
                  {isEditingWall && placement.supports_custom_image && !placement.custom_image_url && (
                    <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-1.5 px-1.5 py-0.5 rounded bg-[#0B0B0E]/90 border border-[#D4A853]/45 text-[9px] font-medium text-[#F7DC94] whitespace-nowrap shadow">
                      Своя картинка
                    </div>
                  )}

                  {/* Subtle title tooltip on hover in view mode */}
                  {!isEditingWall && (
                    <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-1/2 -translate-x-1/2 top-full mt-1.5 px-2.5 py-1 rounded-md bg-[#0B0B0E]/90 border border-white/12 text-[11px] font-medium text-[#F5F3EE] whitespace-nowrap shadow-lg">
                      {placement.item_name}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

            {/* Lower-room foreground layers pinned to the base 16:9 hearth coordinate box */}
            <div
              className="absolute inset-x-0 bottom-0 z-20 pointer-events-none"
              style={{ height: `${baseRoomHeightPct}%` }}
            >
              {/* Intensifying hearth blaze inside firebox during camera dive / pull-out */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute z-[15] transition-opacity duration-700"
                style={{
                  left: '41.94%',
                  top: '64.56%',
                  width: '16.13%',
                  height: '23.56%',
                  opacity: isZoomedInHearth ? 1 : 0,
                  background:
                    'radial-gradient(ellipse at 50% 62%, rgba(255,252,224,0.98) 0%, rgba(255,190,64,0.9) 42%, rgba(249,102,20,0.68) 76%, transparent 100%)',
                  mixBlendMode: 'screen',
                }}
              />

              {/* Layer 3: Cozy Armchair in foreground facing the hearth */}
              <div className="absolute inset-0 z-20 pointer-events-none">
                <DenArmchairForeground />
              </div>

              {/* Layer 4: Player's Created RPG Hero standing in the bottom-right corner of the Den */}
              {denHero && (
                <div
                  className={`group absolute bottom-[1.5%] right-[3.5%] sm:right-[4.5%] w-[16%] sm:w-[15%] z-20 select-none ${
                    isEditingWall ? 'pointer-events-none opacity-80' : 'pointer-events-auto'
                  }`}
                >
                  {/* Ground contact shadow under boots */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-[2%] left-[12%] right-[12%] h-[11%] rounded-full bg-black/70 blur-[7px]"
                  />
                  {/* Warm hearth rim-light reflected from the fireplace on the left */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-[12%] rounded-full bg-amber-500/15 blur-xl opacity-70"
                  />
                  <PixelHeroSprite
                    classId={denHero.class_id}
                    gender={denHero.gender}
                    className="relative w-full h-auto block -scale-x-100 drop-shadow-[0_12px_18px_rgba(0,0,0,0.82)] transition-transform duration-300 group-hover:-translate-y-0.5"
                  />
                  {!isEditingWall && (
                    <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-0 bottom-full mb-1.5 px-2.5 py-1 rounded-md bg-[#0B0B0E]/92 border border-[#D4A853]/30 text-[11px] font-medium text-[#F5F3EE] whitespace-nowrap shadow-xl">
                      <span className="text-[#F5F3EE] font-semibold">{denHero.character_name}</span>
                      <span className="text-[#9A968E]">
                        {' '}
                        · {denHero.class_name} · Ур. {denHero.level}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Layer 5: Entrance to Eldoria right under the fireplace hearth */}
              {!isEditingWall && (
                <div
                  className={`absolute bottom-[2.2%] sm:bottom-[3%] left-1/2 -translate-x-1/2 z-30 transition-opacity duration-200 ${
                    isPortalCameraActive ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
                  }`}
                >
                  <button
                    type="button"
                    disabled={isTransitioning}
                    onClick={handleStartAdventure}
                    className="group inline-flex items-center gap-1.5 sm:gap-2 px-3 py-1.5 sm:px-5 sm:py-2 rounded-lg border border-[#F59E0B]/65 bg-gradient-to-b from-[#2A1307]/92 via-[#1D0C05]/95 to-[#120703]/95 text-[#FFE8B0] hover:text-[#FFF8E2] hover:border-[#FBBF24] hover:from-[#431B08]/95 hover:to-[#1F0C04]/95 shadow-[0_6px_22px_rgba(0,0,0,0.78),0_0_20px_rgba(249,115,22,0.34)] hover:shadow-[0_8px_26px_rgba(0,0,0,0.85),0_0_28px_rgba(251,146,60,0.62)] text-[11px] sm:text-sm font-semibold tracking-wide transition-all duration-200 whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    <Flame className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#FB923C] group-hover:text-[#FDE047] transition-colors shrink-0" />
                    <span>Начать приключение</span>
                  </button>
                </div>
              )}
            </div>

            {/* Living Den mascots: Ugolyok warming by the fireplace & Snezhok exploring paintings */}
            <DenMascotOverlay
              stageRef={stageRef}
              placements={placements}
              ownPlacementsCount={ownDenQuery.data ? ownDenQuery.data.placements.length : null}
              baseRoomHeightPct={baseRoomHeightPct}
              wallSegments={wallSegments}
              isViewingOwnDen={isViewingOwnDen}
              viewedOwnerUsername={viewedOwnerUsername}
              isEditingWall={isEditingWall}
              isPortalCameraActive={isPortalCameraActive}
              activeDraggingPlacementId={dragState?.hasMoved ? dragState.placementId : null}
              reactionEvent={mascotReactionEvent}
            />
          </div>
        </div>

        {/* Selected Picture Edit Toolbar (appears cleanly underneath the stage while editing own wall) */}
        {isViewingOwnDen && isEditingWall && (
          <div className="rounded-xl border border-[#D4A853]/25 bg-[#141419]/85 backdrop-blur-md px-4 py-3.5 space-y-3">
            {/* Wall Height / Segment Extension Status & Action */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
              <div className="flex items-center gap-2 text-xs text-[#9A968E]">
                <span className="font-mono tabular-nums text-[#D4A853] font-semibold">
                  Сегментов стены: {wallSegments} / {maxWallSegments}
                </span>
                {wallSegments < maxWallSegments && !hasPaintingOnTopSegment && (
                  <span className="text-[#9A968E]">
                    — повесьте картину на верхний сегмент, чтобы надстроить стену вверх
                  </span>
                )}
              </div>

              {canExpandWall && (
                <button
                  type="button"
                  disabled={expandWallMutation.isPending}
                  onClick={() => expandWallMutation.mutate()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-55"
                >
                  <ArrowUpFromLine className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {expandWallMutation.isPending ? 'Надстраиваем...' : 'Добавить сегмент стены'}
                  </span>
                </button>
              )}
            </div>
            {selectedPlacement ? (
              <div className="space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-[#9A968E]">
                      <Move className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                      <span>Перетаскивайте картину прямо по стене</span>
                    </div>
                    <p className="text-sm font-semibold text-[#F5F3EE] truncate mt-0.5">
                      {selectedPlacement.item_name}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                    {/* Size controls */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-[#9A968E] whitespace-nowrap">Размер</span>
                      <button
                        type="button"
                        onClick={() => commitWidth(selectedPlacement.id, selectedWidth - 3)}
                        disabled={selectedWidth <= MIN_WIDTH_PERCENT}
                        aria-label="Уменьшить картину"
                        className="p-1.5 rounded-md border border-white/12 text-[#F5F3EE] hover:border-[#D4A853]/50 disabled:opacity-40 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="range"
                        min={MIN_WIDTH_PERCENT}
                        max={MAX_WIDTH_PERCENT}
                        step={1}
                        value={Math.round(selectedWidth)}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          widthMutationSeqRef.current.set(
                            selectedPlacement.id,
                            ++globalDenMutationSeqRef.current
                          );
                          setDraftWidthById((prev) => ({
                            ...prev,
                            [selectedPlacement.id]: val,
                          }));
                        }}
                        onPointerUp={(e) => {
                          commitWidth(selectedPlacement.id, Number(e.currentTarget.value));
                        }}
                        onPointerCancel={(e) => {
                          commitDraftWidthIfDirty(selectedPlacement, Number(e.currentTarget.value));
                        }}
                        onBlur={(e) => {
                          commitDraftWidthIfDirty(selectedPlacement, Number(e.currentTarget.value));
                        }}
                        onKeyUp={(e) => {
                          commitWidth(selectedPlacement.id, Number(e.currentTarget.value));
                        }}
                        aria-label="Ширина картины на стене"
                        className="w-24 sm:w-28 accent-[#D4A853] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => commitWidth(selectedPlacement.id, selectedWidth + 3)}
                        disabled={selectedWidth >= MAX_WIDTH_PERCENT}
                        aria-label="Увеличить картину"
                        className="p-1.5 rounded-md border border-white/12 text-[#F5F3EE] hover:border-[#D4A853]/50 disabled:opacity-40 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-mono text-xs tabular-nums text-[#D4A853] w-9 text-right">
                        {Math.round(selectedWidth)}%
                      </span>
                    </div>

                    {/* Frame selector */}
                    <div className="flex items-center gap-1.5">
                      <Frame className="w-3.5 h-3.5 text-[#9A968E] shrink-0" />
                      {DEN_FRAME_STYLES.map((styleKey) => {
                        const active = selectedPlacement.frame_style === styleKey;
                        return (
                          <button
                            key={styleKey}
                            type="button"
                            onClick={() =>
                              mutatePlacement(selectedPlacement.id, { frame_style: styleKey })
                            }
                            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              active
                                ? 'bg-[#D4A853] text-[#0B0B0E]'
                                : 'border border-white/12 text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25'
                            }`}
                          >
                            {DEN_FRAME_STYLE_LABELS[styleKey].replace(' рама', '')}
                          </button>
                        );
                      })}
                    </div>

                    {/* Layer & Remove */}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          mutatePlacement(selectedPlacement.id, { bring_to_front: true })
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-white/12 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853]/50 hover:text-[#D4A853] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <ArrowUpToLine className="w-3.5 h-3.5 shrink-0" />
                        <span>Наверх</span>
                      </button>

                      <button
                        type="button"
                        disabled={removeMutation.isPending}
                        onClick={() => removeMutation.mutate(selectedPlacement.id)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-red-400/30 text-xs font-medium text-red-300 hover:bg-red-500/15 hover:border-red-400/55 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Снять</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Custom image controls for shapeshifter paintings («Перевёртыш») */}
                {selectedPlacement.supports_custom_image && (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingPlacementImage(true);
                    }}
                    onDragLeave={() => setIsDraggingPlacementImage(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDraggingPlacementImage(false);
                      const file = Array.from(e.dataTransfer.files ?? []).find((f) =>
                        f.type.startsWith('image/')
                      );
                      if (file) {
                        void handleUploadImageForPlacement(selectedPlacement.id, file);
                      }
                    }}
                    className={`pt-3 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg transition-colors ${
                      isDraggingPlacementImage
                        ? 'bg-[#D4A853]/10 ring-1 ring-[#D4A853]/60 px-3 pb-2.5'
                        : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#D4A853]">
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span>Изображение картины «Перевёртыш»</span>
                      </div>
                      <p className="text-[11px] text-[#9A968E] mt-0.5">
                        Загрузите файл с диска, перетащите картинку сюда или нажмите Ctrl+V (PNG, JPEG, WebP, GIF, AVIF до 5 МБ).
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <input
                        ref={placementImageInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            void handleUploadImageForPlacement(selectedPlacement.id, file);
                            e.target.value = '';
                          }
                        }}
                      />

                      <button
                        type="button"
                        disabled={uploadingPlacementId === selectedPlacement.id || updateMutation.isPending}
                        onClick={() => placementImageInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        {uploadingPlacementId === selectedPlacement.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : (
                          <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {uploadingPlacementId === selectedPlacement.id
                            ? 'Загружаем...'
                            : selectedPlacement.custom_image_url
                              ? 'Заменить картинку'
                              : 'Загрузить картинку'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={uploadingPlacementId === selectedPlacement.id || updateMutation.isPending}
                        onClick={async () => {
                          const file = await readImageFromClipboard();
                          if (file) {
                            void handleUploadImageForPlacement(selectedPlacement.id, file);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-white/15 bg-[#0B0B0E]/75 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853]/55 hover:text-[#D4A853] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
                        <span>Из буфера</span>
                      </button>

                      {selectedPlacement.custom_image_url && (
                        <button
                          type="button"
                          disabled={uploadingPlacementId === selectedPlacement.id || updateMutation.isPending}
                          onClick={() =>
                            mutatePlacement(selectedPlacement.id, { custom_image_url: null })
                          }
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-white/12 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                          <span>Сбросить</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#9A968E]">
                Нажмите на любую картину на стене, чтобы изменить её размер, рамку, картинку «Перевёртыша» или снять.
                Новые картины можно повесить из вашей коллекции ниже.
              </p>
            )}
          </div>
        )}
      </section>

      {/* Collectible Wall Tray (only visible in your own Den; height preserved when visiting others to prevent layout shift) */}
      {isViewingOwnDen ? (
      <section
        ref={collectionSectionRef}
        className="scroll-mt-20 rounded-2xl border border-white/10 bg-[#141419]/65 backdrop-blur-md p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
              Коллекционные картины для стены
            </h2>
            <p className="text-xs text-[#9A968E] mt-0.5">
              Здесь показаны ваши коллекционные предметы, которые разрешено вешать в Берлоге.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-[#9A968E]">
            <span className="font-mono tabular-nums">
              На стене: <strong className="text-[#D4A853]">{placements.length}</strong>
            </span>
            <Link
              to="/shop"
              className="inline-flex items-center gap-1.5 text-[#D4A853] hover:text-[#E5BC6B] font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
              <span>В магазин</span>
            </Link>
          </div>
        </div>

        {ownDenQuery.isLoading ? (
          <div className="py-10 text-center text-sm text-[#9A968E]">Загрузка Берлоги...</div>
        ) : ownDenQuery.isError ? (
          <div className="py-8 text-center text-sm text-red-300">
            Не удалось загрузить состояние Берлоги. Попробуйте обновить страницу.
          </div>
        ) : availableItems.length === 0 ? (
          <div className="rounded-xl border border-white/[0.07] bg-[#0B0B0E]/45 px-5 py-8 text-center space-y-3">
            <Sparkles className="w-6 h-6 text-[#D4A853]/70 mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-[#F5F3EE]">
                У вас пока нет картин для стены
              </p>
              <p className="text-xs text-[#9A968E] max-w-md mx-auto">
                Приобретите коллекционные предметы с возможностью размещения на стене в магазине
                или получите их через обмен.
              </p>
            </div>
            <Link
              to="/shop"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
              <span>Открыть магазин</span>
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 items-start">
            {availableItems.map((item) => {
              const allHung = item.placed_count >= item.owned_quantity;
              const isAddingThis = addingItemId === item.item_id && addMutation.isPending;

              return (
                <article
                  key={item.item_id}
                  className={`flex flex-col rounded-xl border bg-[#0B0B0E]/55 overflow-hidden transition-colors ${
                    item.supports_custom_image
                      ? 'border-[#D4A853]/35 hover:border-[#D4A853]/70'
                      : 'border-white/12 hover:border-[#D4A853]/40'
                  }`}
                >
                  <div className="relative w-full bg-[#101015]/70 border-b border-white/[0.07]">
                    <WallArtworkImage
                      iconKey={item.icon_key}
                      iconUrl={item.icon_url}
                      alt={item.name}
                      className="block w-full h-auto select-none"
                    />
                    {item.supports_custom_image && (
                      <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#0B0B0E]/85 border border-[#D4A853]/40 text-[10px] font-semibold text-[#F7DC94] leading-none">
                        <Sparkles className="w-2.5 h-2.5 text-[#D4A853] shrink-0" />
                        <span>Своё фото</span>
                      </span>
                    )}
                  </div>
                  <div className="p-3 space-y-2.5">
                    <div>
                      <h3 className="text-xs font-semibold text-[#F5F3EE] leading-snug line-clamp-2">
                        {item.name}
                      </h3>
                      <p className="text-[11px] font-mono tabular-nums text-[#9A968E] mt-1">
                        На стене: {item.placed_count} / {item.owned_quantity}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={allHung || isAddingThis}
                      onClick={() => handleHangItem(item)}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] disabled:bg-white/[0.06] disabled:text-[#68655F] disabled:cursor-not-allowed"
                    >
                      {item.supports_custom_image ? (
                        <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Plus className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>
                        {isAddingThis
                          ? 'Вешаем...'
                          : allHung
                            ? 'Все на стене'
                            : item.supports_custom_image
                              ? 'Своя картинка'
                              : 'Повесить'}
                      </span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
      ) : (
        <div aria-hidden="true" style={{ minHeight: `${ownTrayHeight}px` }} />
      )}

      {/* User Profile section relocated under all Den content */}
      <ProfilePage embedded />

      {/* Dedicated Modal for hanging a «Перевёртыш» painting with custom user image */}
      {hangCustomModalItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="den-custom-hang-title"
          onClick={() => {
            if (!addMutation.isPending && !isUploadingModalImage) {
              setHangCustomModalItem(null);
              setHangCustomImageUrl(null);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl border border-[#D4A853]/30 bg-[#141419]/96 shadow-2xl overflow-hidden my-auto"
          >
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 text-[#D4A853] shrink-0" />
                <h2
                  id="den-custom-hang-title"
                  className="font-display text-lg sm:text-xl font-semibold text-[#F5F3EE] truncate"
                >
                  {hangCustomModalItem.name}
                </h2>
              </div>
              <button
                type="button"
                disabled={addMutation.isPending || isUploadingModalImage}
                onClick={() => {
                  setHangCustomModalItem(null);
                  setHangCustomImageUrl(null);
                }}
                aria-label="Закрыть окно загрузки картины"
                className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] disabled:opacity-40 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[82vh] overflow-y-auto">
              <p className="text-xs sm:text-sm text-[#9A968E]">
                Загрузите любую картинку с диска, перетащите файл или вставьте из буфера обмена (Ctrl+V) — она украсит вашу Берлогу и будет видна всем гостям.
              </p>

              {/* Dropzone & live framed preview */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingModalImage(true);
                }}
                onDragLeave={() => setIsDraggingModalImage(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingModalImage(false);
                  const file = Array.from(e.dataTransfer.files ?? []).find((f) =>
                    f.type.startsWith('image/')
                  );
                  if (file) {
                    void handleUploadImageForHangModal(file);
                  }
                }}
                className={`rounded-xl border-2 border-dashed p-5 flex flex-col items-center justify-center gap-4 text-center transition-colors ${
                  isDraggingModalImage
                    ? 'border-[#D4A853] bg-[#D4A853]/12'
                    : 'border-white/15 bg-[#0B0B0E]/60 hover:border-[#D4A853]/45'
                }`}
              >
                <input
                  ref={modalImageInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      void handleUploadImageForHangModal(file);
                      e.target.value = '';
                    }
                  }}
                />

                {hangCustomImageUrl ? (
                  <div className="flex flex-col items-center gap-3 w-full">
                    <div className={`max-w-full ${getFrameOuterClasses(hangCustomFrameStyle)}`}>
                      <div className={getFrameInnerClasses(hangCustomFrameStyle)}>
                        <WallArtworkImage
                          iconKey={hangCustomModalItem.icon_key}
                          iconUrl={hangCustomImageUrl}
                          alt="Предпросмотр вашей картины"
                          className="block max-h-60 w-auto max-w-full h-auto select-none"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        disabled={isUploadingModalImage}
                        onClick={() => modalImageInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-[#141419] text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853]/60 hover:text-[#D4A853] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                        <span>Выбрать другую</span>
                      </button>
                      <button
                        type="button"
                        disabled={isUploadingModalImage}
                        onClick={async () => {
                          const file = await readImageFromClipboard();
                          if (file) {
                            void handleUploadImageForHangModal(file);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-[#141419] text-xs font-medium text-[#9A968E] hover:border-[#D4A853]/60 hover:text-[#F5F3EE] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
                        <span>Из буфера</span>
                      </button>
                      <button
                        type="button"
                        disabled={isUploadingModalImage}
                        onClick={() => setHangCustomImageUrl(null)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                        <span>Очистить</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="w-12 h-12 rounded-xl bg-[#D4A853]/12 border border-[#D4A853]/30 flex items-center justify-center text-[#D4A853]">
                      {isUploadingModalImage ? (
                        <Loader2 className="w-6 h-6 animate-spin" />
                      ) : (
                        <Upload className="w-6 h-6" />
                      )}
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-[#F5F3EE]">
                        {isUploadingModalImage
                          ? 'Загружаем изображение...'
                          : 'Перетащите картинку сюда или выберите файл'}
                      </p>
                      <p className="text-[11px] text-[#9A968E]">
                        PNG, JPEG, WebP, GIF или AVIF до 5 МБ · можно вставить через Ctrl+V
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        disabled={isUploadingModalImage}
                        onClick={() => modalImageInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                        <span>Выбрать файл с диска</span>
                      </button>
                      <button
                        type="button"
                        disabled={isUploadingModalImage}
                        onClick={async () => {
                          const file = await readImageFromClipboard();
                          if (file) {
                            void handleUploadImageForHangModal(file);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/15 bg-[#141419] text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853]/60 hover:text-[#D4A853] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
                        <span>Вставить из буфера</span>
                      </button>
                    </div>
                  </>
                )}
              </div>

              {/* Frame picker */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0B0B0E]/45 px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-xs text-[#9A968E]">
                  <Frame className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                  <span>Рамка на стене</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {DEN_FRAME_STYLES.map((styleKey) => {
                    const active = hangCustomFrameStyle === styleKey;
                    return (
                      <button
                        key={styleKey}
                        type="button"
                        onClick={() => setHangCustomFrameStyle(styleKey)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-[#D4A853] text-[#0B0B0E]'
                            : 'border border-white/12 text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25'
                        }`}
                      >
                        {DEN_FRAME_STYLE_LABELS[styleKey].replace(' рама', '')}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-white/[0.08] bg-[#0B0B0E]/45 flex flex-wrap items-center justify-end gap-2.5">
              {!hangCustomImageUrl && (
                <button
                  type="button"
                  disabled={addMutation.isPending || isUploadingModalImage}
                  onClick={() => handleConfirmHangCustomModal(null)}
                  className="px-3.5 py-2 rounded-lg border border-white/15 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/30 transition-colors cursor-pointer disabled:opacity-45"
                >
                  Повесить без картинки
                </button>
              )}
              <button
                type="button"
                disabled={!hangCustomImageUrl || addMutation.isPending || isUploadingModalImage}
                onClick={() => handleConfirmHangCustomModal(hangCustomImageUrl)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {addMutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Check className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{addMutation.isPending ? 'Вешаем...' : 'Повесить на стену'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clean Lightbox Modal when clicking a picture in view mode */}
      {previewPlacement && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="den-art-preview-title"
          onClick={() => setPreviewPlacement(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border border-white/15 bg-[#141419]/95 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <h2
                id="den-art-preview-title"
                className="font-display text-lg font-semibold text-[#F5F3EE] truncate"
              >
                {previewPlacement.item_name}
              </h2>
              <button
                type="button"
                onClick={() => setPreviewPlacement(null)}
                aria-label="Закрыть просмотр картины"
                className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 flex flex-col items-center gap-4 max-h-[80vh] overflow-y-auto">
              <div className={`max-w-full ${getFrameOuterClasses(previewPlacement.frame_style)}`}>
                <div className={getFrameInnerClasses(previewPlacement.frame_style)}>
                  <WallArtworkImage
                    iconKey={previewPlacement.icon_key}
                    iconUrl={previewPlacement.custom_image_url ?? previewPlacement.icon_url}
                    alt={previewPlacement.item_name}
                    className="block max-h-[58vh] w-auto max-w-full h-auto select-none"
                  />
                </div>
              </div>
              {previewPlacement.item_description && (
                <p className="text-sm text-[#9A968E] text-center max-w-lg">
                  {previewPlacement.item_description}
                </p>
              )}

              {/* Quick custom image replacement right from the preview modal for Den owner */}
              {isViewingOwnDen && previewPlacement.supports_custom_image && (
                <div className="w-full pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-center gap-2">
                  <input
                    ref={lightboxImageInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        void handleUploadImageForPlacement(previewPlacement.id, file);
                        e.target.value = '';
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingPlacementId === previewPlacement.id || updateMutation.isPending}
                    onClick={() => lightboxImageInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {uploadingPlacementId === previewPlacement.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>
                      {uploadingPlacementId === previewPlacement.id
                        ? 'Загружаем...'
                        : previewPlacement.custom_image_url
                          ? 'Заменить картинку'
                          : 'Загрузить свою картинку'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={uploadingPlacementId === previewPlacement.id || updateMutation.isPending}
                    onClick={async () => {
                      const file = await readImageFromClipboard();
                      if (file) {
                        void handleUploadImageForPlacement(previewPlacement.id, file);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-[#0B0B0E]/75 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853]/55 hover:text-[#D4A853] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
                    <span>Из буфера (Ctrl+V)</span>
                  </button>
                  {previewPlacement.custom_image_url && (
                    <button
                      type="button"
                      disabled={uploadingPlacementId === previewPlacement.id || updateMutation.isPending}
                      onClick={() =>
                        mutatePlacement(previewPlacement.id, { custom_image_url: null })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>Сбросить</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
