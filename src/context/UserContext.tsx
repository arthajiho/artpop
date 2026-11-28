'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { UserProfile } from '@/types';

interface UserContextType {
  user: UserProfile | null;
  login: (id: string, pw: string) => boolean;
  signup: (userData: Omit<UserProfile, 'coins' | 'createdAt'>) => boolean;
  updateProfile: (updated: Partial<UserProfile>) => void;
  logout: () => void;
  deductCoins: (amount: number) => boolean;
  addCoins: (amount: number) => void;
  isSoundEnabled: boolean;
  toggleSound: () => void;
  playSfx: (type: 'click' | 'enter' | 'cheer' | 'gift') => void;
}

const UserContext = createContext<UserContextType | undefined>(undefined);

const USERS_DB_KEY = 'art_users_v4';
const CURRENT_USER_KEY = 'art_current_user_v4';
const SOUND_STORAGE_KEY = 'art_sound_enabled_v4';

const DEFAULT_USERS: UserProfile[] = [
  {
    id: 'admin',
    pw: '1234',
    name: '홍길동',
    nickname: '아트마스터',
    email: 'admin@gallery.art',
    phone: '010-1234-5678',
    coins: 2500,
    createdAt: new Date().toISOString(),
  },
];

export const UserProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [users, setUsers] = useState<UserProfile[]>(DEFAULT_USERS);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isSoundEnabled, setIsSoundEnabled] = useState<boolean>(true);

  useEffect(() => {
    try {
      const savedUsers = localStorage.getItem(USERS_DB_KEY);
      if (savedUsers) {
        setUsers(JSON.parse(savedUsers));
      } else {
        localStorage.setItem(USERS_DB_KEY, JSON.stringify(DEFAULT_USERS));
      }

      const savedCurrentUser = localStorage.getItem(CURRENT_USER_KEY);
      if (savedCurrentUser) {
        setUser(JSON.parse(savedCurrentUser));
      }

      const savedSound = localStorage.getItem(SOUND_STORAGE_KEY);
      if (savedSound !== null) {
        setIsSoundEnabled(savedSound === 'true');
      }
    } catch (e) {
      console.warn('Failed to load storage data', e);
    }
  }, []);

  const login = (id: string, pw: string): boolean => {
    const found = users.find((u) => u.id === id && u.pw === pw);
    if (found) {
      setUser(found);
      localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(found));
      return true;
    }
    return false;
  };

  const signup = (userData: Omit<UserProfile, 'coins' | 'createdAt'>): boolean => {
    if (users.find((u) => u.id === userData.id)) {
      return false; // Already exists
    }
    const newUser: UserProfile = {
      ...userData,
      coins: 2000,
      createdAt: new Date().toISOString(),
    };
    const updatedUsers = [...users, newUser];
    setUsers(updatedUsers);
    setUser(newUser);
    localStorage.setItem(USERS_DB_KEY, JSON.stringify(updatedUsers));
    localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(newUser));
    return true;
  };

  const updateProfile = (updated: Partial<UserProfile>) => {
    if (!user) return;
    const updatedUser = { ...user, ...updated };
    setUser(updatedUser);
    const updatedUsers = users.map((u) => (u.id === user.id ? updatedUser : u));
    setUsers(updatedUsers);
    localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(updatedUser));
    localStorage.setItem(USERS_DB_KEY, JSON.stringify(updatedUsers));
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem(CURRENT_USER_KEY);
  };

  const deductCoins = (amount: number): boolean => {
    if (!user || user.coins < amount) return false;
    updateProfile({ coins: user.coins - amount });
    return true;
  };

  const addCoins = (amount: number) => {
    if (!user) return;
    updateProfile({ coins: user.coins + amount });
  };

  const toggleSound = () => {
    setIsSoundEnabled((prev) => {
      const next = !prev;
      localStorage.setItem(SOUND_STORAGE_KEY, String(next));
      return next;
    });
  };

  const playSfx = (type: 'click' | 'enter' | 'cheer' | 'gift') => {
    if (!isSoundEnabled || typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      if (type === 'click') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.setValueAtTime(600, ctx.currentTime);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.05);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.06);
      } else if (type === 'enter') {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.06);
          gain.gain.setValueAtTime(0.15, ctx.currentTime + idx * 0.06);
          gain.gain.linearRampToValueAtTime(0.001, ctx.currentTime + idx * 0.06 + 0.15);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime + idx * 0.06);
          osc.stop(ctx.currentTime + idx * 0.06 + 0.18);
        });
      } else if (type === 'gift') {
        [440, 554.37, 659.25, 880, 1108.73].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.05);
          gain.gain.setValueAtTime(0.18, ctx.currentTime + idx * 0.05);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.05 + 0.25);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime + idx * 0.05);
          osc.stop(ctx.currentTime + idx * 0.05 + 0.3);
        });
      }
    } catch (e) {}
  };

  return (
    <UserContext.Provider
      value={{
        user,
        login,
        signup,
        updateProfile,
        logout,
        deductCoins,
        addCoins,
        isSoundEnabled,
        toggleSound,
        playSfx,
      }}
    >
      {children}
    </UserContext.Provider>
  );
};

export const useUser = () => {
  const context = useContext(UserContext);
  if (!context) throw new Error('useUser must be used within UserProvider');
  return context;
};
