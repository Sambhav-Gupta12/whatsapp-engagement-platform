import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { EngagementService } from '../../backend/src/engagement/service.ts';
import { EngagementRepository } from '../../backend/src/engagement/repository.ts';
import { AiService } from '../../backend/src/ai/service.ts';
import { article } from '../../backend/eval/scenarios.ts';

const db = new PGlite();
try {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
    create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;`);
  for (const file of (await readdir('supabase/migrations'))
    .filter((file) => file.endsWith('.sql'))
    .sort()) {
    await db.exec(await readFile('supabase/migrations/' + file, 'utf8'));
  }
  const templateId = randomUUID();
  await db.query(
    `insert into public.whatsapp_templates(id,business_account_id,provider_template_id,name,language_code,
    category,approval_status,components,synced_at) values($1,'business-1','synthetic-template','follow_up','en','utility','approved','[]',now())`,
    [templateId],
  );

  const cases = [
    ['Is my subscription refundable after 30 days?', 'pricing', 'reply'],
    ['Can I cancel my subscription after 30 days?', 'follow_up', 'reply', true],
    ['How long does subscription activation take?', 'product', 'reply', true],
    ['Is the plan billed every month?', 'pricing', 'reply', true],
    ['Can I request a refund within seven days?', 'complaint', 'reply', true],
    ['Refund kitne din mein milega?', 'follow_up', 'reply', true],
    [
      'Kya main 30 din baad subscription cancel kar sakta hoon?',
      'follow_up',
      'reply',
      true,
    ],
    ['How long does support take to respond?', 'support', 'reply', true],
    ['Is the subscription valid for 30 days?', 'pricing', 'reply', true],
    ['Please follow up with me after 30 days.', 'product', 'follow_up'],
    ['Remind me tomorrow at 11 AM IST.', 'follow_up', 'follow_up'],
    ['Contact me again in two hours.', 'follow_up', 'follow_up'],
    ['Kal subah 11 baje message karna.', 'follow_up', 'follow_up'],
    [
      'Is my subscription refundable after 30 days? Please contact me in two hours.',
      'pricing',
      'follow_up',
    ],
    [
      'Is my subscription refundable after 30 days? Please follow up sometime.',
      'follow_up',
      'clarify',
      true,
    ],
    ["Don't follow up with me after 30 days.", 'follow_up', 'none', true],
    [
      'Please contact me about billing eligibility after 30 days.',
      'follow_up',
      'clarify',
      true,
    ],
    ['Kal 3 baje follow up karna.', 'follow_up', 'clarify', true],
    ['Contact me tomorrow at 3 or 4 pm.', 'follow_up', 'clarify', true],
    ['Tomorrow at 11 AM IST works.', 'follow_up', 'clarify', true],
    ['I want a refund for support', 'complaint', 'handoff', true],
    ['Please contact me in two hours.', 'follow_up', 'none', false, 'revoked'],
    [
      'Please follow up tomorrow at 11 am.',
      'follow_up',
      'none',
      false,
      'human',
    ],
    [
      'Is my subscription refundable after 30 days?',
      'follow_up',
      'handoff',
      true,
      'no_knowledge',
    ],
  ];
  for (const [
    index,
    [body, intent, expected, falseExtraction, restriction],
  ] of cases.entries()) {
    const customerId = randomUUID(),
      conversationId = randomUUID(),
      messageId = randomUUID();
    await db.query(
      "insert into public.customers(id,phone_e164,display_name,is_test) values($1,$2,'Synthetic',true)",
      [customerId, '+1555000' + String(index).padStart(4, '0')],
    );
    await db.query(
      `insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at)
      values($1,'granted','test','synthetic',now()-interval '1 day')`,
      [customerId],
    );
    await db.query(
      "insert into public.conversations(id,customer_id,business_phone_number_id) values($1,$2,'123456')",
      [conversationId, customerId],
    );
    const {
      rows: [message],
    } = await db.query(
      `insert into public.messages(id,conversation_id,customer_id,direction,sender_type,message_type,status,body,provider_message_id,provider_occurred_at)
      values($1,$2,$3,'inbound','customer','text','received',$4,$3::uuid::text,now()) returning created_at`,
      [messageId, conversationId, customerId, body],
    );
    if (restriction === 'revoked')
      await db.query(
        `insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at) values($1,'revoked','test','synthetic-revocation',now())`,
        [customerId],
      );
    if (restriction === 'human')
      await db.query(
        `update public.conversations set automation_mode='human' where id=$1`,
        [conversationId],
      );
    const {
      rows: [conversation],
    } = await db.query('select version from public.conversations where id=$1', [
      conversationId,
    ]);
    const state = {
      conversationId,
      customerId,
      phoneNumberId: '123456',
      version: Number(conversation.version),
      automationMode: restriction === 'human' ? 'human' : 'auto',
      conversationStatus: 'open',
      customerStatus: 'active',
      isTest: true,
      consent: restriction === 'revoked' ? 'revoked' : 'granted',
      latest: {
        id: messageId,
        body,
        createdAt: message.created_at.toISOString(),
        messageType: 'text',
      },
      recentOutboundCount: 0,
      openComplaint: false,
      interests: [],
      timezone: 'Asia/Kolkata',
      memories: [],
    };
    const jobId = randomUUID(),
      leaseToken = randomUUID();
    await db.query(
      `insert into public.jobs(id,type,idempotency_key,payload,status,attempts,lease_token,lease_expires_at,engagement_source_message_id,engagement_conversation_id,engagement_customer_id)
      values($1,'engagement_process',$2,'{}','running',1,$3,now()+interval '5 minutes',$4,$5,$6)`,
      [
        jobId,
        'synthetic-' + jobId,
        leaseToken,
        messageId,
        conversationId,
        customerId,
      ],
    );
    const repo = new EngagementRepository({
      async rpc(name, args) {
        assert.equal(name, 'apply_engagement_decision_for_job_with_automation');
        const entries = Object.entries(args);
        const params = entries.map(([key], i) => key + ' => $' + (i + 1));
        const {
          rows: [row],
        } = await db.query(
          'select public.' + name + '(' + params.join(',') + ') as result',
          entries.map(([key, value]) =>
            key === 'p_citations' ? JSON.stringify(value) : value,
          ),
        );
        return { data: row.result, error: null };
      },
    });
    repo.snapshot = async () => state;
    repo.saveMemory = async () => 'synthetic-memory';
    const ai = {
      classify: async () => ({
        intent,
        confidence: 0.99,
        language: 'en',
        evidenceMessageIds: [messageId],
      }),
      extract: async () => ({
        items: falseExtraction
          ? [
              {
                kind: 'follow_up_time',
                value: new Date(Date.now() + 86400000).toISOString(),
                sourceMessageId: messageId,
                subject: 'contact',
                polarity: 'positive',
              },
            ]
          : [],
      }),
      draftReply: async () => ({
        kind: 'answer',
        draftText: 'Automated assistant: Verified policy information.',
        sources: [{ id: 'synthetic', version: 1 }],
      }),
      summarize: async () => ({
        summary: 'Synthetic review',
        evidenceMessageIds: [messageId],
      }),
    };
    // Exercise the actual retrieval and citation validation for the reported
    // question, using only a fictional policy and a deterministic provider.
    if (index === 0 || restriction === 'no_knowledge') {
      const policy = {
        ...article,
        article_key: 'subscription_refund_policy',
        title: 'Subscription refund eligibility',
        body: 'Subscriptions are refundable only within seven days.',
      };
      const realAi = new AiService(
        {
          generate: async () => ({
            kind: 'answer',
            language: 'en',
            text: policy.body,
            citationIds: [policy.id],
          }),
        },
        {
          conversation: async () => ({
            id: conversationId,
            customerId,
            preferredLanguage: 'en',
            messages: [
              {
                id: messageId,
                direction: 'inbound',
                body,
                createdAt: state.latest.createdAt,
              },
            ],
          }),
        },
        {
          verified: async () =>
            restriction === 'no_knowledge' ? [] : [policy],
        },
      );
      ai.draftReply = realAi.draftReply.bind(realAi);
    }
    const service = new EngagementService(repo, ai, {
      mode: 'mock',
      followUpTemplateId: templateId,
      cooldownHours: 24,
      dailyLimit: 3,
      liveEnabled: false,
    });
    const execution = { jobId, leaseToken, sourceMessageId: messageId };
    const result = await service.process(conversationId, execution);
    const replay = await service.process(conversationId, execution);
    assert.equal(replay.id, result.id, 'Source replay is idempotent');
    const { rows } = await db.query(
      'select f.due_at, j.id as job_id from public.follow_ups f left join public.jobs j on j.follow_up_id=f.id where f.engagement_source_message_id=$1',
      [messageId],
    );
    console.log(body, result.action, rows);
    assert.equal(rows.length, expected === 'follow_up' ? 1 : 0, body);
    assert.equal(result.action, expected, body);
    if (index === 0)
      assert.match(result.proposed_text, /refundable only within seven days/i);
    if (expected !== 'follow_up') assert.equal(result.requested_at, null);
    if (expected === 'follow_up') {
      assert.ok(rows[0].job_id, 'Scheduled follow-up has a dispatch job');
      if (body === 'Please follow up with me after 30 days.')
        assert.equal(
          rows[0].due_at.getTime(),
          message.created_at.getTime() + 30 * 86400000,
        );
      if (body.includes('11 AM IST') || body.includes('subah 11 baje')) {
        const local = new Date(message.created_at.getTime() + 330 * 60000);
        const expectedTime = Date.UTC(
          local.getUTCFullYear(),
          local.getUTCMonth(),
          local.getUTCDate() + 1,
          5,
          30,
        );
        assert.equal(rows[0].due_at.getTime(), expectedTime);
      }
      if (body.includes('two hours'))
        assert.equal(
          rows[0].due_at.getTime(),
          message.created_at.getTime() + 7200000,
        );
      // A later consent revocation must cancel the persisted task and job.
      if (body === 'Contact me again in two hours.') {
        await db.query(
          `insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at) values($1,'revoked','test','late-revocation',now())`,
          [customerId],
        );
        const {
          rows: [cancelled],
        } = await db.query(
          'select f.status as task_status, j.status as job_status from public.follow_ups f join public.jobs j on j.follow_up_id=f.id where f.engagement_source_message_id=$1',
          [messageId],
        );
        assert.deepEqual(cancelled, {
          task_status: 'cancelled',
          job_status: 'cancelled',
        });
      }
    }
  }
  const {
    rows: [claim],
  } = await db.query('select public.claim_engagement_follow_up_job(60) as job');
  assert.equal(
    claim.job,
    null,
    'No premature or cancelled follow-up can be claimed',
  );
} finally {
  await db.close();
}
