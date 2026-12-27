import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Map,
  Package,
  ScrollText,
  Sliders,
  UserSearch,
  Users,
} from 'lucide-react';
import { ApiError, api } from '../../../api/client';
import { useToast } from '../../../components/Layout';
import type {
  IdleRpgEntityType,
  IdleRpgWorldRegistryDTO,
} from '../../../types/idleRpg';
import { AdminEldoriaFatiguePanel } from '../../admin/AdminEldoriaFatiguePanel';
import { AdminEldoriaQuestsPanel } from '../../admin/AdminEldoriaQuestsPanel';
import type { EldoriaWorldView } from '../useEldoriaWorld';
import { AdminEldoriaPlayersPanel } from './AdminEldoriaPlayersPanel';
import { EldoriaCharactersEditor } from './EldoriaCharactersEditor';
import { EldoriaItemsEditor } from './EldoriaItemsEditor';
import { EldoriaLocationsEditor } from './EldoriaLocationsEditor';
import { EldoriaQuestEditor } from './EldoriaQuestEditor';

type StudioTab = 'quests' | 'characters' | 'items' | 'locations' | 'players' | 'balance';

interface AdminEldoriaStudioPanelProps {
  world: EldoriaWorldView;
}

export function AdminEldoriaStudioPanel({ world }: AdminEldoriaStudioPanelProps) {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [studioTab, setStudioTab] = useState<StudioTab>('quests');

  const saveMutation = useMutation({
    mutationFn: ({ entityType, payload }: { entityType: IdleRpgEntityType; payload: unknown }) =>
      api.upsertAdminIdleRpgEntity(entityType, payload),
    onSuccess: (res) => {
      queryClient.setQueryData(['idle-rpg-world'], res.world);
      queryClient.invalidateQueries({ queryKey: ['idle-rpg-state'] });
      queryClient.invalidateQueries({ queryKey: ['admin-idle-rpg-quests'] });
      notify('Изменения сохранены и сразу применены в Элдории.', 'success');
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось сохранить изменения.', 'error');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: ({
      entityType,
      entityId,
    }: {
      entityType: IdleRpgEntityType;
      entityId: string;
    }) => api.deleteAdminIdleRpgEntity(entityType, entityId),
    onSuccess: (res) => {
      queryClient.setQueryData(['idle-rpg-world'], res.world);
      queryClient.invalidateQueries({ queryKey: ['idle-rpg-state'] });
      queryClient.invalidateQueries({ queryKey: ['admin-idle-rpg-quests'] });
      notify(
        res.action === 'reset'
          ? 'Базовая сущность возвращена к стандартным параметрам.'
          : 'Пользовательская сущность удалена.',
        'success'
      );
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось выполнить действие.', 'error');
    },
  });

  const isSaving = saveMutation.isPending || deleteMutation.isPending;

  const handleSaveEntity = async (
    entityType: IdleRpgEntityType,
    payload: unknown
  ): Promise<IdleRpgWorldRegistryDTO | null> => {
    try {
      const res = await saveMutation.mutateAsync({ entityType, payload });
      return res.world;
    } catch {
      return null;
    }
  };

  const handleDeleteOrResetEntity = async (
    entityType: IdleRpgEntityType,
    entityId: string
  ): Promise<IdleRpgWorldRegistryDTO | null> => {
    try {
      const res = await deleteMutation.mutateAsync({ entityType, entityId });
      return res.world;
    } catch {
      return null;
    }
  };

  const tabs: Array<{ id: StudioTab; label: string; count?: number; icon: React.ReactNode }> = [
    {
      id: 'quests',
      label: 'Квесты и диалоги',
      count: world.quests.length,
      icon: <ScrollText className="w-3.5 h-3.5" />,
    },
    {
      id: 'characters',
      label: 'Персонажи',
      count: world.npcs.length + world.enemies.length,
      icon: <Users className="w-3.5 h-3.5" />,
    },
    {
      id: 'items',
      label: 'Предметы',
      count: world.equipment.length + world.consumables.length,
      icon: <Package className="w-3.5 h-3.5" />,
    },
    {
      id: 'locations',
      label: 'Локации',
      count: world.locations.length,
      icon: <Map className="w-3.5 h-3.5" />,
    },
    {
      id: 'players',
      label: 'Игроки',
      icon: <UserSearch className="w-3.5 h-3.5" />,
    },
    {
      id: 'balance',
      label: 'Баланс и награды',
      icon: <Sliders className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <section className="space-y-3">
      <div className="rounded-xl border border-white/[0.08] bg-[#14141A] overflow-hidden divide-y divide-white/[0.06]">
        <div className="px-3.5 py-2 bg-[#0F0F14] flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <h2 className="font-display text-sm font-semibold text-[#F5F3EE]">
            Мастерская Элдории
          </h2>
          <p className="text-[11px] text-[#9A968E]">
            Квесты, персонажи, предметы, локации, игроки и баланс
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1.5 bg-[#14141A]">
          {tabs.map((tab) => {
            const active = studioTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStudioTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                    : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.04]'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      active ? 'text-[#0B0B0E]/80' : 'text-[#7A766E]'
                    }`}
                  >
                    ({tab.count})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {studioTab === 'quests' && (
        <EldoriaQuestEditor
          world={world}
          isSaving={isSaving}
          onSaveEntity={handleSaveEntity}
          onDeleteOrResetEntity={handleDeleteOrResetEntity}
        />
      )}

      {studioTab === 'characters' && (
        <EldoriaCharactersEditor
          world={world}
          isSaving={isSaving}
          onSaveEntity={handleSaveEntity}
          onDeleteOrResetEntity={handleDeleteOrResetEntity}
        />
      )}

      {studioTab === 'items' && (
        <EldoriaItemsEditor
          world={world}
          isSaving={isSaving}
          onSaveEntity={handleSaveEntity}
          onDeleteOrResetEntity={handleDeleteOrResetEntity}
        />
      )}

      {studioTab === 'locations' && (
        <EldoriaLocationsEditor
          world={world}
          isSaving={isSaving}
          onSaveEntity={handleSaveEntity}
          onDeleteOrResetEntity={handleDeleteOrResetEntity}
        />
      )}

      {studioTab === 'players' && <AdminEldoriaPlayersPanel />}

      {studioTab === 'balance' && (
        <div className="space-y-3">
          <AdminEldoriaFatiguePanel />
          <AdminEldoriaQuestsPanel />
        </div>
      )}
    </section>
  );
}
