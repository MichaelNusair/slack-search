import { WebClient } from '@slack/web-api';

export interface SlackMessage {
  ts: string;
  text: string;
  user?: string;
  threadTs?: string;
  replyCount?: number;
  channel?: string;
  channelName?: string;
  date: Date;
}

export interface SlackChannel {
  id: string;
  name: string;
  isMember: boolean;
}

export interface SearchOptions {
  channels?: string[];
  keywords: string[];
  startDate?: Date;
  endDate?: Date;
  includeThreads?: boolean;
  limit?: number;
}

export interface SearchResult {
  messages: SlackMessage[];
  channelsSearched: string[];
  totalFound: number;
}

export class SlackSearchClient {
  private client: WebClient;
  private channelCache: Map<string, SlackChannel> = new Map();

  constructor(token: string) {
    this.client = new WebClient(token);
  }

  async testConnection(): Promise<{ ok: boolean; team?: string; user?: string }> {
    const result = await this.client.auth.test();
    return {
      ok: result.ok ?? false,
      team: result.team,
      user: result.user,
    };
  }

  async listChannels(): Promise<SlackChannel[]> {
    const result = await this.client.conversations.list({
      types: 'public_channel,private_channel',
      limit: 1000,
    });

    const channels: SlackChannel[] = (result.channels ?? []).map((ch) => ({
      id: ch.id ?? '',
      name: ch.name ?? '',
      isMember: ch.is_member ?? false,
    }));

    channels.forEach((ch) => this.channelCache.set(ch.id, ch));
    return channels;
  }

  async getMemberChannels(): Promise<SlackChannel[]> {
    const channels = await this.listChannels();
    return channels.filter((ch) => ch.isMember);
  }

  async searchChannelHistory(
    channelId: string,
    keywords: string[],
    options: { startDate?: Date; endDate?: Date; limit?: number } = {}
  ): Promise<SlackMessage[]> {
    const limit = options.limit ?? 1000;
    const messages: SlackMessage[] = [];

    const result = await this.client.conversations.history({
      channel: channelId,
      limit,
      oldest: options.startDate
        ? (options.startDate.getTime() / 1000).toString()
        : undefined,
      latest: options.endDate
        ? (options.endDate.getTime() / 1000).toString()
        : undefined,
    });

    const channel = this.channelCache.get(channelId);
    const keywordPattern = new RegExp(keywords.join('|'), 'i');

    for (const msg of result.messages ?? []) {
      if (!msg.text || !keywordPattern.test(msg.text)) {
        continue;
      }

      messages.push({
        ts: msg.ts ?? '',
        text: msg.text,
        user: msg.user,
        threadTs: msg.thread_ts,
        replyCount: msg.reply_count,
        channel: channelId,
        channelName: channel?.name,
        date: new Date(parseFloat(msg.ts ?? '0') * 1000),
      });
    }

    return messages;
  }

  async getThreadReplies(
    channelId: string,
    threadTs: string
  ): Promise<SlackMessage[]> {
    const result = await this.client.conversations.replies({
      channel: channelId,
      ts: threadTs,
      limit: 100,
    });

    const channel = this.channelCache.get(channelId);

    return (result.messages ?? []).map((msg) => ({
      ts: msg.ts ?? '',
      text: msg.text ?? '',
      user: msg.user,
      threadTs: msg.thread_ts,
      channel: channelId,
      channelName: channel?.name,
      date: new Date(parseFloat(msg.ts ?? '0') * 1000),
    }));
  }

  async search(options: SearchOptions): Promise<SearchResult> {
    const memberChannels = await this.getMemberChannels();
    const channelsToSearch = options.channels
      ? memberChannels.filter(
          (ch) =>
            options.channels!.includes(ch.id) ||
            options.channels!.includes(ch.name)
        )
      : memberChannels;

    if (channelsToSearch.length === 0) {
      throw new Error(
        'No channels to search. Invite the bot to channels first using /invite @BotName'
      );
    }

    const allMessages: SlackMessage[] = [];

    for (const channel of channelsToSearch) {
      const messages = await this.searchChannelHistory(
        channel.id,
        options.keywords,
        {
          startDate: options.startDate,
          endDate: options.endDate,
          limit: options.limit,
        }
      );

      if (options.includeThreads) {
        for (const msg of messages) {
          if (msg.replyCount && msg.replyCount > 0) {
            const replies = await this.getThreadReplies(channel.id, msg.ts);
            allMessages.push(...replies);
          } else {
            allMessages.push(msg);
          }
        }
      } else {
        allMessages.push(...messages);
      }
    }

    allMessages.sort((a, b) => b.date.getTime() - a.date.getTime());

    return {
      messages: allMessages,
      channelsSearched: channelsToSearch.map((ch) => ch.name),
      totalFound: allMessages.length,
    };
  }
}
