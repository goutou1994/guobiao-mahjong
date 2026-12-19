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

export const App: React.FC = () => {
  const connect = useGameStore((s) => s.connect);
  const grandWinCinema = useGameStore((s) => s.grandWinCinema);
  const setGrandWinCinema = useGameStore((s) => s.setGrandWinCinema);

  useEffect(() => {
    connect();
  }, [connect]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#060d1c]">
      <TableCanvas3D />
      <GameHUD />
      <LiveAnalysisPanel />
      <ActionBar />
      <LobbyView />
      <SettlementModal />
      <FanCatalogModal />
      <RecommenderModal />
      <AdvisorPromptModal />
      <GmDebugModal />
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
