import React, { createContext, useContext } from 'react';
import type { UserProfileData } from '../services/userProfile';

interface UserProfileContextValue {
  profile: UserProfileData | null;
  openProfileEditor: () => void;
  openSignatureOverview: () => void;
  openSignaturePad: (onSaved?: (dataUrl: string) => void) => void;
  openSignatureAndStampModal?: () => void;
}

const UserProfileContext = createContext<UserProfileContextValue>({
  profile: null,
  openProfileEditor: () => {},
  openSignatureOverview: () => {},
  openSignaturePad: () => {},
  openSignatureAndStampModal: () => {},
});

export const UserProfileProvider: React.FC<{
  value: UserProfileContextValue;
  children: React.ReactNode;
}> = ({ value, children }) => (
  <UserProfileContext.Provider value={value}>
    {children}
  </UserProfileContext.Provider>
);

export function useUserProfileContext(): UserProfileContextValue {
  return useContext(UserProfileContext);
}
