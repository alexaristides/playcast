import React from 'react';
import { PhoneApp } from './controller/PhoneApp';
import { TvApp } from './tv/TvApp';

const App: React.FC = () => {
  const path = window.location.pathname;
  const playMatch = path.match(/^\/play(?:\/([A-Za-z0-9]{1,8}))?\/?$/i);

  if (playMatch) {
    return <PhoneApp initialRoomCode={playMatch[1] ?? ''} />;
  }

  return <TvApp />;
};

export default App;
