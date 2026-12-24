import { configure } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { vi } from 'vitest'

// Some tests run in Node, without a page.
if (typeof window !== 'undefined') {
    Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: vi.fn().mockImplementation(query => ({
            matches: false,
            media: query,
            onchange: null,
            addListener: vi.fn(), // deprecated
            removeListener: vi.fn(), // deprecated
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            dispatchEvent: vi.fn(),
        })),
    })

    window.ResizeObserver = class ResizeObserver {
        observe() { }
        unobserve() { }
        disconnect() { }
    }
}

// A Raspberry Pi under load needs more than the default second to render a page.
configure({ asyncUtilTimeout: 20000 })
