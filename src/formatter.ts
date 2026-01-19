import type { SlackMessage, SearchResult } from './slack-client.js';

export function formatAsMarkdown(result: SearchResult, title: string): string {
  const lines: string[] = [];

  lines.push(`# ${title}`);
  lines.push('');
  lines.push(`> **Channels searched:** ${result.channelsSearched.join(', ')}`);
  lines.push(`> **Total messages found:** ${result.totalFound}`);
  lines.push(`> **Generated:** ${new Date().toISOString()}`);
  lines.push('');
  lines.push('---');
  lines.push('');

  const groupedByDate = new Map<string, SlackMessage[]>();
  for (const msg of result.messages) {
    const dateKey = msg.date.toISOString().split('T')[0];
    if (!groupedByDate.has(dateKey)) {
      groupedByDate.set(dateKey, []);
    }
    groupedByDate.get(dateKey)!.push(msg);
  }

  for (const [date, messages] of groupedByDate) {
    lines.push(`## ${date}`);
    lines.push('');

    for (const msg of messages) {
      const time = msg.date.toISOString().split('T')[1].slice(0, 5);
      const channel = msg.channelName ? `#${msg.channelName}` : '';
      const threadIndicator =
        msg.threadTs && msg.threadTs !== msg.ts ? ' (reply)' : '';
      const replyCount = msg.replyCount ? ` [${msg.replyCount} replies]` : '';

      lines.push(`### [${time}] ${channel}${threadIndicator}${replyCount}`);
      lines.push('');
      lines.push(formatMessageText(msg.text));
      lines.push('');
    }
  }

  return lines.join('\n');
}

function formatMessageText(text: string): string {
  return text
    .replace(/<@U[A-Z0-9]+>/g, '@user')
    .replace(/<!channel>/g, '@channel')
    .replace(/<!here>/g, '@here')
    .replace(/<(https?:\/\/[^|>]+)\|([^>]+)>/g, '[$2]($1)')
    .replace(/<(https?:\/\/[^>]+)>/g, '$1')
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n');
}

export function formatAsJson(result: SearchResult): string {
  return JSON.stringify(result, null, 2);
}

export function formatAsConsole(result: SearchResult): string {
  const lines: string[] = [];

  lines.push(`\n📊 Search Results`);
  lines.push(`   Channels: ${result.channelsSearched.join(', ')}`);
  lines.push(`   Found: ${result.totalFound} messages\n`);

  for (const msg of result.messages.slice(0, 50)) {
    const date = msg.date.toISOString().split('T')[0];
    const time = msg.date.toISOString().split('T')[1].slice(0, 5);
    const channel = msg.channelName ? `#${msg.channelName}` : '';
    const preview = msg.text.slice(0, 200).replace(/\n/g, ' ');

    lines.push(`[${date} ${time}] ${channel}`);
    lines.push(`   ${preview}${msg.text.length > 200 ? '...' : ''}`);
    lines.push('');
  }

  if (result.messages.length > 50) {
    lines.push(`... and ${result.messages.length - 50} more messages`);
  }

  return lines.join('\n');
}
