// src/setupTests.ts
import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';

import process from 'process';
globalThis.process = process;

const ASYNC_QUERY_TIMEOUT_MS = 3000;
configure({ asyncUtilTimeout: ASYNC_QUERY_TIMEOUT_MS });
