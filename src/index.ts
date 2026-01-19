#!/usr/bin/env node

import { Command } from 'commander';
import { writeFileSync } from 'fs';
import { SlackSearchClient } from './slack-client.js';
import {
  formatAsMarkdown,
  formatAsJson,
  formatAsConsole,
} from './formatter.js';

export { SlackSearchClient } from './slack-client.js';
export type {
  SlackMessage,
  SlackChannel,
  SearchOptions,
  SearchResult,
} from './slack-client.js';
export { formatAsMarkdown, formatAsJson, formatAsConsole } from './formatter.js';

const program = new Command();

program
  .name('slack-search')
  .description(
    'Search Slack channel history and generate context documents for AI assistants'
  )
  .version('1.0.0');

program
  .command('channels')
  .description('List channels the bot has access to')
  .option(
    '-t, --token <token>',
    'Slack bot token',
    process.env.SLACK_BOT_TOKEN
  )
  .action(async (options) => {
    if (!options.token) {
      console.error(
        'Error: Slack token required. Use --token or set SLACK_BOT_TOKEN env var.'
      );
      process.exit(1);
    }

    try {
      const client = new SlackSearchClient(options.token);

      const auth = await client.testConnection();
      console.log(`\n✅ Connected to workspace: ${auth.team}`);

      const channels = await client.listChannels();
      const memberChannels = channels.filter((ch) => ch.isMember);

      console.log('\n📁 Channels bot is member of:\n');
      for (const ch of memberChannels) {
        console.log(`   #${ch.name} (${ch.id})`);
      }

      console.log(`\n📊 Total: ${memberChannels.length} channels\n`);

      if (memberChannels.length === 0) {
        console.log(
          '💡 Tip: Invite the bot to channels using /invite @BotName\n'
        );
      }
    } catch (error) {
      console.error('Error:', (error as Error).message);
      process.exit(1);
    }
  });

program
  .command('search')
  .description('Search for messages matching keywords')
  .argument(
    '<keywords...>',
    'Keywords to search for (space-separated, OR logic)'
  )
  .option(
    '-t, --token <token>',
    'Slack bot token',
    process.env.SLACK_BOT_TOKEN
  )
  .option('-c, --channels <channels>', 'Comma-separated channel names or IDs')
  .option('-o, --output <file>', 'Output file (supports .md, .json)')
  .option('--threads', 'Include thread replies', false)
  .option('--limit <number>', 'Max messages per channel', '1000')
  .option('--days <number>', 'Only search last N days')
  .option(
    '--format <format>',
    'Output format: console, markdown, json',
    'console'
  )
  .action(async (keywords: string[], options) => {
    if (!options.token) {
      console.error(
        'Error: Slack token required. Use --token or set SLACK_BOT_TOKEN env var.'
      );
      process.exit(1);
    }

    try {
      const client = new SlackSearchClient(options.token);

      const searchOptions = {
        keywords,
        channels: options.channels?.split(','),
        includeThreads: options.threads,
        limit: parseInt(options.limit, 10),
        startDate: options.days
          ? new Date(
              Date.now() - parseInt(options.days, 10) * 24 * 60 * 60 * 1000
            )
          : undefined,
      };

      console.log(`\n🔍 Searching for: ${keywords.join(', ')}`);
      if (searchOptions.channels) {
        console.log(`   Channels: ${searchOptions.channels.join(', ')}`);
      }
      if (searchOptions.startDate) {
        console.log(
          `   Since: ${searchOptions.startDate.toISOString().split('T')[0]}`
        );
      }
      console.log('');

      const result = await client.search(searchOptions);

      let output: string;
      const format = options.output?.endsWith('.json')
        ? 'json'
        : options.output?.endsWith('.md')
          ? 'markdown'
          : options.format;

      switch (format) {
        case 'json':
          output = formatAsJson(result);
          break;
        case 'markdown':
          output = formatAsMarkdown(result, `Search: ${keywords.join(', ')}`);
          break;
        default:
          output = formatAsConsole(result);
      }

      if (options.output) {
        writeFileSync(options.output, output);
        console.log(`✅ Results saved to ${options.output}`);
      } else {
        console.log(output);
      }
    } catch (error) {
      console.error('Error:', (error as Error).message);
      process.exit(1);
    }
  });

program
  .command('analyze')
  .description('Analyze a topic and generate a summary document')
  .argument('<topic>', 'Topic to analyze (e.g., "authentication bugs")')
  .option(
    '-t, --token <token>',
    'Slack bot token',
    process.env.SLACK_BOT_TOKEN
  )
  .option('-o, --output <file>', 'Output file', 'analysis.md')
  .option('--days <number>', 'Only search last N days', '365')
  .action(async (topic: string, options) => {
    if (!options.token) {
      console.error(
        'Error: Slack token required. Use --token or set SLACK_BOT_TOKEN env var.'
      );
      process.exit(1);
    }

    try {
      const client = new SlackSearchClient(options.token);

      const keywords = topic.split(' ').filter((k: string) => k.length > 2);

      console.log(`\n📊 Analyzing: "${topic}"`);
      console.log(`   Keywords: ${keywords.join(', ')}`);
      console.log(`   Period: Last ${options.days} days\n`);

      const result = await client.search({
        keywords,
        includeThreads: true,
        limit: 1000,
        startDate: new Date(
          Date.now() - parseInt(options.days, 10) * 24 * 60 * 60 * 1000
        ),
      });

      const output = formatAsMarkdown(result, `Analysis: ${topic}`);
      writeFileSync(options.output, output);

      console.log(`✅ Analysis saved to ${options.output}`);
      console.log(
        `   Found ${result.totalFound} messages across ${result.channelsSearched.length} channels`
      );
    } catch (error) {
      console.error('Error:', (error as Error).message);
      process.exit(1);
    }
  });

program.parse();
