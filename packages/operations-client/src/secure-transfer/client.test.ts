import { it, expect, vi } from 'vitest'
import { memberTransfers, staffTransfers } from './index.js'

it('requires a verified roster before sealing or sending', async () => {
  const post = vi.fn().mockResolvedValue({ ticket: 'invalid' })
  const prepared = vi.fn()
  await expect(
    memberTransfers(post, '{}').send({ text: 'fixture', seconds: 600 }, prepared),
  ).rejects.toThrow()
  expect(prepared).not.toHaveBeenCalled()
  expect(post).toHaveBeenCalledOnce()
  expect(JSON.stringify(post.mock.calls)).not.toContain('fixture')
})
it('rejects an unexpected claim state and malformed inbox', async () => {
  const post = vi.fn().mockResolvedValue({ state: 'read' })
  await expect(memberTransfers(post, '{}').status('id')).rejects.toThrow()
  await expect(staffTransfers(post, 'staff').inbox()).rejects.toThrow()
})
