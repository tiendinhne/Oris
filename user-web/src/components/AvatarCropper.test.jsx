import { expect, it } from 'vitest'
import { clamp } from './AvatarCropper'

it('clamp giữ ảnh phủ kín khung 280px', () => {
  expect(clamp(50, 400)).toBe(0)       // không để hở mép trái/trên
  expect(clamp(-500, 400)).toBe(-120)  // không để hở mép phải/dưới: 280 - 400
  expect(clamp(-60, 400)).toBe(-60)    // trong khoảng hợp lệ thì giữ nguyên
})
