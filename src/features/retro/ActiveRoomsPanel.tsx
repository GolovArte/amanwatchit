import React from 'react';
import { Gamepad2, Radio, Users } from 'lucide-react';
import type { RetroRoomDTO } from './webrtcConfig';

interface ActiveRoomsPanelProps {
  rooms: RetroRoomDTO[];
  connected: boolean;
  currentHostRoomId?: string | null;
  joiningRoomId?: string | null;
  onJoinRoom: (room: RetroRoomDTO) => void;
}

export const ActiveRoomsPanel: React.FC<ActiveRoomsPanelProps> = ({
  rooms,
  connected,
  currentHostRoomId,
  joiningRoomId,
  onJoinRoom,
}) => {
  return (
    <section
      aria-label="Активные комнаты"
      className="rounded-xl border border-white/10 bg-[#141419]/85 px-4 py-3 backdrop-blur-md"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radio
            className={`h-4 w-4 ${rooms.length > 0 ? 'text-emerald-400' : 'text-[#D4A853]'}`}
          />
          <h2 className="text-sm font-semibold text-[#F5F3EE]">Активные комнаты</h2>
          <span className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[11px] text-[#D4A853]">
            {rooms.length}
          </span>
        </div>
        {!connected && (
          <span className="text-[11px] text-[#9A968E]">Подключение к списку комнат…</span>
        )}
      </div>

      {rooms.length === 0 ? (
        <p className="mt-2 text-xs text-[#9A968E]">
          Сейчас нет открытых комнат. Выберите игру на 2+ игроков и нажмите «Создать комнату», чтобы
          пригласить друзей.
        </p>
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {rooms.map((room) => {
            const isFull = room.occupiedCount >= room.maxPlayers;
            const isOwnHost = currentHostRoomId === room.roomId;
            const isJoining = joiningRoomId === room.roomId;
            return (
              <div
                key={room.roomId}
                className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#0E0E14]/90 px-3 py-2.5 transition-colors hover:border-[#D4A853]/35"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-xs font-semibold text-[#F5F3EE]">
                      {room.gameTitle}
                    </span>
                    <span className="shrink-0 rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-[#D4A853]">
                      {room.platform}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[#9A968E]">
                    <span className="truncate">Хост: {room.hostName}</span>
                    <span className="inline-flex items-center gap-1 font-mono text-[#F5F3EE]">
                      <Users className="h-3 w-3 text-[#D4A853]" />
                      {room.occupiedCount} / {room.maxPlayers}
                    </span>
                    {/* Strictly render ONLY room.maxPlayers slot indicators (no extra slots 3/4) */}
                    <span className="inline-flex items-center gap-1" aria-hidden="true">
                      {room.slots.slice(0, room.maxPlayers).map((slot) => (
                        <span
                          key={slot.slotIndex}
                          title={
                            slot.occupied
                              ? `Игрок ${slot.slotIndex + 1}: ${slot.username ?? 'занято'}`
                              : `Игрок ${slot.slotIndex + 1}: свободно`
                          }
                          className={`h-2 w-2 rounded-full ${
                            slot.occupied ? 'bg-emerald-400' : 'bg-white/20'
                          }`}
                        />
                      ))}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isFull || isOwnHost || isJoining}
                  onClick={() => onJoinRoom(room)}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    isFull || isOwnHost
                      ? 'cursor-not-allowed border border-white/10 bg-white/5 text-[#9A968E]'
                      : 'cursor-pointer bg-[#D4A853] text-[#0B0B0E] hover:bg-[#e1b967]'
                  }`}
                >
                  <Gamepad2 className="h-3.5 w-3.5" />
                  <span>
                    {isOwnHost
                      ? 'Ваша'
                      : isJoining
                        ? 'Вход…'
                        : isFull
                          ? 'Заполнена'
                          : 'Подключиться'}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
