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
import type { IdleRpgEntityType } from '../../../types/idleRpg';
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

  const handleSaveEntity = async (entityType: IdleRpgEntityType, payload: unknown) => {
    await saveMutation.mutateAsync({ entityType, payload });
  };

  const handleDeleteOrResetEntity = async (entityType: IdleRpgEntityType, entityId: string) => {
    await deleteMutation.mutateAsync({ entityType, entityId });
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
    <section className="space-y-4">
      <div className="rounded-xl border border-white/[0.08] bg-[#14141A] p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F5F3EE]">
              Мастерская Элдории
            </h2>
            <p className="text-xs text-[#9A968E] mt-0.5">
              Создавайте новые квесты с диалогами и развилками, персонажей, предметы и локации, а
              также редактируйте любые уже существующие сущности игры.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0B0B0E] border border-white/[0.08]">
          {tabs.map((tab) => {
            const active = studioTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStudioTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                    : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.04]'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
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
        <div className="space-y-5">
          <AdminEldoriaFatiguePanel />
          <AdminEldoriaQuestsPanel />
        </div>
      )}
    </section>
  );
}
