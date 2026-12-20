import React, { useEffect, useRef } from 'react';
import { MahjongTable3D } from '../three/MahjongTable3D';
import { useGameStore } from '../store/gameStore';

export const TableCanvas3D: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const tableRef = useRef<MahjongTable3D | null>(null);

  const gameState = useGameStore((s) => s.gameState);
  const selectedTileId = useGameStore((s) => s.selectedTileId);
  const hoveredTileKind = useGameStore((s) => s.hoveredTileKind);
  const cameraPreset = useGameStore((s) => s.cameraPreset);
  const theme = useGameStore((s) => s.theme);
  const tileTheme = useGameStore((s) => s.tileTheme);
  const customBackColor = useGameStore((s) => s.customBackColor);
  const aoQuality = useGameStore((s) => s.aoQuality);

  // Mount Three.js scene once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const table = new MahjongTable3D(
      el,
      {
        onSelectTile: (id) => useGameStore.getState().setSelectedTileId(id),
        onDiscardTile: (tileId) =>
          useGameStore.getState().sendAction({ type: 'discard', tileId }),
        onHoverKind: (kind) => useGameStore.getState().setHoveredTileKind(kind),
        onHandScreenPositions: (pos) => useGameStore.getState().setHandScreenPositions(pos),
      },
      useGameStore.getState().theme,
      useGameStore.getState().tileTheme,
      useGameStore.getState().customBackColor,
      useGameStore.getState().aoQuality
    );

    tableRef.current = table;
    if (useGameStore.getState().gameState) {
      table.updateState(useGameStore.getState().gameState!);
    }

    return () => {
      table.dispose();
      tableRef.current = null;
    };
  }, []);

  // Push game state updates to 3D table (and reset 3D scene cleanly when gameState becomes null)
  useEffect(() => {
    if (!tableRef.current) return;
    if (gameState) {
      tableRef.current.updateState(gameState);
    } else {
      tableRef.current.clearState();
    }
  }, [gameState]);

  // Push selection & same-tile highlight
  useEffect(() => {
    if (!tableRef.current) return;
    let highlightKind = hoveredTileKind;
    if (highlightKind === null && selectedTileId !== null && gameState?.mySeat !== null && gameState?.mySeat !== undefined) {
      const me = gameState.players[gameState.mySeat];
      const found = me?.hand?.find((t) => t.id === selectedTileId);
      if (found) highlightKind = found.kind;
    }
    tableRef.current.setSelectionAndHighlight(selectedTileId, highlightKind);
  }, [selectedTileId, hoveredTileKind, gameState]);

  // Push camera preset
  useEffect(() => {
    tableRef.current?.setCameraPreset(cameraPreset);
  }, [cameraPreset]);

  // Push theme
  useEffect(() => {
    tableRef.current?.setTheme(theme);
  }, [theme]);

  // Push tile theme
  useEffect(() => {
    tableRef.current?.setTileTheme(tileTheme);
  }, [tileTheme]);

  // Push custom back color (for classic theme)
  useEffect(() => {
    tableRef.current?.setCustomBackColor(customBackColor);
  }, [customBackColor]);

  // Push Ambient Occlusion quality
  useEffect(() => {
    tableRef.current?.setAOQuality(aoQuality);
  }, [aoQuality]);

  return <div ref={containerRef} className="fixed inset-0 w-full h-full touch-none select-none" />;
};
