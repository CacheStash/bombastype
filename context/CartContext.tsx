import React, { createContext, useContext, useState, useEffect } from 'react';
import { supabase } from '../lib/supabase'; // Pastikan path ke client supabase benar

const CART_STORAGE_KEY = 'bombastype_cart_v1';
const PROMO_STORAGE_KEY = 'bombastype_pending_promo_v1';

export interface CartItem {
  cartId: string; // ID unik untuk setiap baris di keranjang
  id: string; // FIXED: Tambahkan ID (UUID database) ke interface agar tidak error
  fontId: string; // Ini tetap ada sebagai nama font/slug
  name: string;
  price: number;
  tier: string;
  usages: string[];
  font_files: string[];
  webTierLabel?: string;
  metadata?: {
    mpv?: string;
    licensed_to?: string;
    package_label?: string;
    is_single_style?: boolean;
    is_corporate?: boolean;
    selected_scales?: Record<string, string | null> | null;
  };
  hasTrial?: boolean;
  trialFileUrl?: string;
}

interface CartContextType {
  cart: CartItem[];
  addToCart: (item: CartItem) => void;
  removeFromCart: (cartId: string) => void;
  clearCart: () => void;
  cartCount: number;
  
  // Modal Control (Legacy configurator + Try Free Modal)
  isModalOpen: boolean;
  selectedFont: any | null;
  openConfigurator: (font: any) => void;
  closeConfigurator: () => void;
  tryFreeFont: any | null;
  openTryFree: (font: any) => void;
  closeTryFree: () => void;

  // New Validation Logic
  checkExistingTrials: (email: string) => Promise<string[]>;

  // 1-Click Promo Auto-Apply
  pendingPromoCode: string | null;
  setPendingPromoCode: (code: string | null) => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (_) {}
    return [];
  });
  const [pendingPromoCode, setPendingPromoCodeState] = useState<string | null>(() => {
    try {
      return localStorage.getItem(PROMO_STORAGE_KEY) || null;
    } catch (_) {
      return null;
    }
  });
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedFont, setSelectedFont] = useState<any>(null);
  const [tryFreeFont, setTryFreeFont] = useState<any>(null);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch (_) {}
  }, [cart]);

  const setPendingPromoCode = (code: string | null) => {
    const clean = code ? code.trim().toUpperCase() : null;
    setPendingPromoCodeState(clean);
    try {
      if (clean) localStorage.setItem(PROMO_STORAGE_KEY, clean);
      else localStorage.removeItem(PROMO_STORAGE_KEY);
    } catch (_) {}
  };

  const openConfigurator = (font: any) => {
    // Gunakan spread operator untuk memastikan state mendapat objek baru 
    // termasuk membawa properti initialOption jika ada.
    setSelectedFont({ ...font });
    setIsModalOpen(true);
  };

  const closeConfigurator = () => {
    setIsModalOpen(false);
    setSelectedFont(null);
  };

  const openTryFree = (font: any) => {
    setTryFreeFont({ ...font });
  };

  const closeTryFree = () => {
    setTryFreeFont(null);
  };

  const addToCart = (item: CartItem) => {
    setCart((prev) => [...prev, item]);
    closeConfigurator();
  };

  const removeFromCart = (cartId: string) => {
    setCart((prev) => prev.filter(item => item.cartId !== cartId));
  };

  const clearCart = () => {
    setCart([]);
  };

  /**
   * FUNGSI BARU: Mengecek riwayat klaim trial user berdasarkan email
   * Mengembalikan array font_id yang sudah pernah diklaim.
   */
  const checkExistingTrials = async (email: string): Promise<string[]> => {
    if (!email) return [];
    try {
      // 1. Dapatkan user_id dari email via tabel fontbuyer
      const { data: userData, error: userError } = await supabase
        .from('fontbuyer')
        .select('id')
        .eq('email', email)
        .single();
        
      if (userError || !userData) return [];

      // 2. Ambil daftar font_id yang sudah pernah diklaim sebagai trial
      const { data: history, error: historyError } = await supabase
        .from('font_history')
        .select('font_id')
        .eq('user_id', userData.id)
        .eq('download_type', 'trial');

      if (historyError) return [];
      return history ? history.map(h => h.font_id) : [];
    } catch (err) {
      console.error("TRIAL_CHECK_ERROR:", err);
      return [];
    }
  };

  return (
    <CartContext.Provider value={{ 
      cart, addToCart, removeFromCart, clearCart, cartCount: cart.length, 
      isModalOpen, selectedFont, openConfigurator, closeConfigurator,
      tryFreeFont, openTryFree, closeTryFree,
      checkExistingTrials, // Register fungsi baru ke provider
      pendingPromoCode, setPendingPromoCode
    }}>
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used within CartProvider');
  return context;
};