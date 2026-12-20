import React, { useEffect } from 'react';
import { useGameStore } from './store/gameStore';
import { TableCanvas3D } from './components/TableCanvas3D';
import { LobbyView } from './components/LobbyView';
import { GameHUD } from './components/GameHUD';
import { ActionBar } from './components/ActionBar';
import { LiveAnalysisPanel } from './components/LiveAnalysisPanel';
import { FanCatalogModal } from './components/FanCatalogModal';
import { RecommenderModal } from './components/RecommenderModal';
import { AdvisorPromptModal } from './components/AdvisorPromptModal';
import { SettlementModal } from './components/SettlementModal';
import { GrandWinCinema } from './components/GrandWinCinema';
import { GmDebugModal } from './components/GmDebugModal';
import { ThemeLibraryModal } from './components/ThemeLibraryModal';

export const App: React.FC = () => {
  const connect = useGameStore((s) => s.connect);
  const startOfflineGame = useGameStore((s) => s.startOfflineGame);
  const gameState = useGameStore((s) => s.gameState);
  const connectError = useGameStore((s) => s.connectError);
  const grandWinCinema = useGameStore((s) => s.grandWinCinema);
  const setGrandWinCinema = useGameStore((s) => s.setGrandWinCinema);

  useEffect(() => {
    connect();
  }, [connect]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#060d1c]">
      <TableCanvas3D />
      {!gameState && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#040a18]/55 backdrop-blur-[2px]">
          <div className="max-w-md w-full rounded-2xl ms-panel px-6 py-5 text-center space-y-3">
            <div className="text-base font-extrabold tracking-wide text-[#fae09e]">
              {connectError ? '连接暂未就绪' : '正在连接国标麻将牌桌...'}
            </div>
            <p className="text-xs leading-relaxed text-[#b9d0ef]">
              {connectError ?? '正在建立联机通道并同步房间状态，请稍候；或先进入离线单机大厅自行配置开局。'}
            </p>
            <div className="pt-1 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => startOfflineGame()}
                className="w-full px-4 py-2 rounded-lg ms-btn-gold text-xs font-extrabold"
              >
                进入离线单机大厅（本地 3 AI · 出牌不限时）
              </button>
              <div className="flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => connect()}
                  className="px-4 py-1.5 rounded-lg bg-[#12264d] hover:bg-[#1a366b] border border-[#d4a955]/35 text-xs text-[#f6dd9c] font-semibold"
                >
                  重新连接
                </button>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="px-4 py-1.5 rounded-lg bg-[#12264d] hover:bg-[#1a366b] border border-[#d4a955]/35 text-xs text-[#f6dd9c] font-semibold"
                >
                  刷新页面
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <GameHUD />
      <LiveAnalysisPanel />
      <ActionBar />
      <LobbyView />
      <SettlementModal />
      <FanCatalogModal />
      <RecommenderModal />
      <AdvisorPromptModal />
      <GmDebugModal />
      <ThemeLibraryModal />
      {grandWinCinema && (
        <GrandWinCinema
          payload={grandWinCinema}
          onFinish={() => setGrandWinCinema(null)}
        />
      )}
    </div>
  );
};

export default App;
