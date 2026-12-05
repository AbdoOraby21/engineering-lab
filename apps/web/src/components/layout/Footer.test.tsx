import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { PublicSettingsDto } from '@engineering-lab/shared';
import i18n from '../../lib/i18n';

const { mockUseSiteSettings, mockListCategories } = vi.hoisted(() => ({
  mockUseSiteSettings: vi.fn(),
  mockListCategories: vi.fn(async () => []),
}));

vi.mock('../../hooks/useSiteSettings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../hooks/useSiteSettings')>();
  return {
    ...actual,
    useSiteSettings: mockUseSiteSettings,
    DEFAULT_SITE_SETTINGS: actual.DEFAULT_SITE_SETTINGS,
  };
});

vi.mock('../../lib/catalogApi', async () => ({
  listCategories: mockListCategories,
}));

import Footer from './Footer';

function settingsWith(credit: { enabled: boolean; nameAr: string; nameEn: string; url: string }): PublicSettingsDto {
  return {
    storeName: 'Engineering Lab',
    storeNameAr: 'Engineering Lab',
    storeTagline: 'Tagline',
    storeTaglineAr: 'الشعار',
    logoUrl: null,
    faviconUrl: null,
    contactPhone: '+20 100 000 0000',
    contactPhone2: null,
    contactEmail: 'support@example.com',
    whatsapp: '+20 100 000 0000',
    addressAr: 'القاهرة، مصر',
    addressEn: 'Cairo, Egypt',
    workingHoursAr: 'السبت - الخميس، 10 ص - 7 م',
    workingHoursEn: 'Saturday - Thursday, 10 AM - 7 PM',
    socialLinks: {},
    credit,
    freeShippingThreshold: 200000,
    paymentMethods: [],
  };
}

function renderFooter(lang: 'en' | 'ar', settings: PublicSettingsDto) {
  mockUseSiteSettings.mockReturnValue({ data: settings, isLoading: false, refetch: vi.fn() } as never);
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[`/${lang}`]}>
        <Routes>
          <Route path="/:lang" element={<Footer />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Footer developer signature', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it.each(['en', 'ar'] as const)('is always shown in English (%s)', async (lang) => {
    await i18n.changeLanguage(lang);
    renderFooter(lang, settingsWith({ enabled: false, nameAr: 'x', nameEn: 'x', url: 'https://example.com' }));

    const link = screen.getByRole('link', { name: 'Abdelrahman Oraby — portfolio' });
    expect(link.getAttribute('href')).toBe('https://abdo-oraby.myftp.org');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getByText('Designed & Developed by')).toBeTruthy();
  });
});
