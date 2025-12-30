import { Injectable } from '@nestjs/common';
import OpenAI from 'openai';
import { LotToolsService } from '../tools/lot-tools.service';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'function' | 'tool';
  content: string;
  name?: string;
  tool_call_id?: string;
}

@Injectable()
export class OpenAIService {
  private openai: OpenAI;
  private tools: OpenAI.Chat.Completions.ChatCompletionTool[];

  constructor(private readonly lotToolsService: LotToolsService) {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error('Missing OPENAI_API_KEY environment variable');
    }

    this.openai = new OpenAI({ apiKey });

    // Define the tools available to OpenAI
    this.tools = [
      {
        type: 'function',
        function: {
          name: 'add_or_modify_lot',
          description: 'Add or modify lot data. IMPORTANT RULES: 1) If the lot does NOT exist (new lot), you MUST provide BOTH areaM2 AND vendors. Both are required for new lots. 2) If the lot exists, you can update it and areaM2/vendors are optional. Use this when the user wants to add or update lot information like area, comments, etc. For new lots, always include areaM2 and vendors.',
          parameters: {
            type: 'object',
            properties: {
              lotId: {
                type: 'string',
                description: 'The lot ID (e.g., "A1", "B5", "123")',
              },
              areaM2: {
                type: 'number',
                description: 'The area of the lot in square meters. REQUIRED for new lots. Optional for existing lots (only if updating other fields).',
              },
              comments: {
                type: 'string',
                description: 'Optional comments about the lot',
              },
              vendors: {
                type: 'array',
                description: 'REQUIRED for new lots. Array of vendors for the lot. Each vendor must have name and priceUsd. If the lot already exists, this is optional (only if updating other fields).',
                items: {
                  type: 'object',
                  properties: {
                    name: {
                      type: 'string',
                      description: 'Vendor name',
                    },
                    priceUsd: {
                      type: 'number',
                      description: 'Price in USD',
                    },
                    comments: {
                      type: 'string',
                      description: 'Optional comments about the vendor',
                    },
                  },
                  required: ['name', 'priceUsd'],
                },
              },
            },
            required: ['lotId'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'add_vendor_to_lot',
          description: 'Add a vendor to an EXISTING lot. The lot must already exist. If the lot does not exist, use add_or_modify_lot instead to create the lot with vendors. Use this when the user wants to add an additional vendor to an existing lot.',
          parameters: {
            type: 'object',
            properties: {
              lotId: {
                type: 'string',
                description: 'The lot ID (e.g., "A1", "B5", "123") - must already exist',
              },
              vendorName: {
                type: 'string',
                description: 'The name of the vendor',
              },
              priceUsd: {
                type: 'number',
                description: 'The price in USD',
              },
              comments: {
                type: 'string',
                description: 'Optional comments about the vendor',
              },
            },
            required: ['lotId', 'vendorName', 'priceUsd'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'update_vendor',
          description: 'Update vendor information (price and/or comments) for an existing vendor on a lot. IMPORTANT: If you are unsure about the exact vendor name, FIRST call get_lot_info to get all vendors for that lot, then use the exact vendor name from the list. Use this when the user wants to change the price or comments of an existing vendor.',
          parameters: {
            type: 'object',
            properties: {
              lotId: {
                type: 'string',
                description: 'The lot ID (e.g., "A1", "B5", "123")',
              },
              vendorName: {
                type: 'string',
                description: 'The exact name of the vendor to update (case-insensitive matching is supported). If unsure, first call get_lot_info to see all vendors for the lot.',
              },
              priceUsd: {
                type: 'number',
                description: 'The new price in USD (optional, but at least one of priceUsd or comments must be provided)',
              },
              comments: {
                type: 'string',
                description: 'The new comments about the vendor (optional, use empty string to remove, but at least one of priceUsd or comments must be provided)',
              },
            },
            required: ['lotId', 'vendorName'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'delete_vendor',
          description: 'Delete a vendor from a lot. Use this when the user wants to remove a vendor from a lot.',
          parameters: {
            type: 'object',
            properties: {
              lotId: {
                type: 'string',
                description: 'The lot ID (e.g., "A1", "B5", "123")',
              },
              vendorName: {
                type: 'string',
                description: 'The name of the vendor to delete',
              },
            },
            required: ['lotId', 'vendorName'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'add_unavailable_lots',
          description: 'Mark one or more lots as unavailable. Use this when the user wants to mark lots as unavailable.',
          parameters: {
            type: 'object',
            properties: {
              lotIds: {
                type: 'array',
                items: {
                  type: 'string',
                },
                description: 'Array of lot IDs to mark as unavailable',
              },
            },
            required: ['lotIds'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'remove_unavailable_lots',
          description: 'Mark one or more lots as available (remove from unavailable list). Use this when the user wants to mark lots as available or make them available again.',
          parameters: {
            type: 'object',
            properties: {
              lotIds: {
                type: 'array',
                items: {
                  type: 'string',
                },
                description: 'Array of lot IDs to mark as available',
              },
            },
            required: ['lotIds'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'get_lot_info',
          description: 'Get detailed information about a specific lot including area, comments, vendors, and availability status. Use this when the user asks about a specific lot or wants details about a lot.',
          parameters: {
            type: 'object',
            properties: {
              lotId: {
                type: 'string',
                description: 'The lot ID to get information for',
              },
            },
            required: ['lotId'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'list_lots',
          description: 'List all lots with their basic information. Use this when the user asks to see all lots, list lots, or wants an overview of available lots.',
          parameters: {
            type: 'object',
            properties: {
              includeUnavailable: {
                type: 'boolean',
                description: 'Whether to include unavailable lots in the list (default: true)',
              },
            },
            required: [],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'get_unavailable_lots',
          description: 'Get a list of all unavailable lots. Use this when the user asks which lots are unavailable or wants to see unavailable lots.',
          parameters: {
            type: 'object',
            properties: {},
            required: [],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'search_lots',
          description: 'Search for lots by ID pattern. Use this when the user wants to find lots matching a pattern or search for specific lots.',
          parameters: {
            type: 'object',
            properties: {
              pattern: {
                type: 'string',
                description: 'The search pattern to match against lot IDs (case-insensitive)',
              },
            },
            required: [],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'delete_lot',
          description: 'Delete a lot completely from the database, including all its vendors and removing it from unavailable lots. Use this when the user asks to delete a lot, remove all data from a lot, or delete lot completely.',
          parameters: {
            type: 'object',
            properties: {
              lotId: {
                type: 'string',
                description: 'The lot ID to delete completely',
              },
            },
            required: ['lotId'],
          },
        },
      },
    ];
  }

  /**
   * Execute a tool call
   */
  private async executeToolCall(toolCall: OpenAI.Chat.Completions.ChatCompletionMessageToolCall): Promise<string> {
    const { name, arguments: args } = toolCall.function;
    
    console.log(`[OpenAI] Executing tool call: ${name} (id: ${toolCall.id})`);
    console.log(`[OpenAI] Tool arguments: ${args}`);

    try {
      const parsedArgs = JSON.parse(args);
      console.log(`[OpenAI] Parsed arguments:`, parsedArgs);

      let result: string;
      switch (name) {
        case 'add_or_modify_lot':
          result = await this.lotToolsService.addOrModifyLot(parsedArgs);
          break;
        case 'add_vendor_to_lot':
          result = await this.lotToolsService.addVendorToLot(parsedArgs);
          break;
        case 'update_vendor':
          result = await this.lotToolsService.updateVendor(parsedArgs);
          break;
        case 'delete_vendor':
          result = await this.lotToolsService.deleteVendor(parsedArgs);
          break;
        case 'add_unavailable_lots':
          result = await this.lotToolsService.addUnavailableLots(parsedArgs);
          break;
        case 'remove_unavailable_lots':
          result = await this.lotToolsService.removeUnavailableLots(parsedArgs);
          break;
        case 'get_lot_info':
          result = await this.lotToolsService.getLotInfo(parsedArgs);
          break;
        case 'list_lots':
          result = await this.lotToolsService.listLots(parsedArgs);
          break;
        case 'get_unavailable_lots':
          result = await this.lotToolsService.getUnavailableLots();
          break;
        case 'search_lots':
          result = await this.lotToolsService.searchLots(parsedArgs);
          break;
        case 'delete_lot':
          result = await this.lotToolsService.deleteLot(parsedArgs);
          break;
        default:
          result = `Unknown tool: ${name}`;
      }
      
      console.log(`[OpenAI] Tool result: ${result}`);
      return result;
    } catch (error: any) {
      console.error(`[OpenAI] Error executing tool ${name}:`, error);
      return `Error executing tool ${name}: ${error.message}`;
    }
  }

  /**
   * Process a conversation with OpenAI, handling tool calls
   */
  async processConversation(messages: ChatMessage[]): Promise<string> {
    console.log('[OpenAI] Processing conversation with', messages.length, 'messages');
    console.log('[OpenAI] User messages:', messages.filter(m => m.role === 'user').map(m => m.content));

    const systemMessage: ChatMessage = {
      role: 'system',
      content: `You are a helpful assistant that manages lot data. You can communicate in both English and Spanish.

You can:
- Add or modify lot data (IMPORTANT: New lots MUST have BOTH areaM2 AND vendors - both are required when creating a new lot)
- Add vendors to EXISTING lots (the lot must already exist)
- Update vendor information (price, comments) - vendor name matching is case-insensitive and supports partial matches
- Delete vendors from lots
- Mark lots as unavailable
- Mark lots as available (remove from unavailable list)
- Answer questions about lots (get information, list lots, search lots)
- Delete lots completely

IMPORTANT RULES: 
1. For data integrity, all lots must have at least one vendor. When creating a new lot, you MUST provide vendors.
2. When creating a new lot, areaM2 (area in square meters) is REQUIRED and must be greater than 0.
3. If a user tries to create a lot without areaM2 or vendors, inform them that both are required and ask for the missing information.

IMPORTANT: Always format your responses using Markdown. Use:
- **bold** for lot IDs and important information
- Headers (##, ###) for sections
- Lists (- or 1.) for multiple items
- ✅ for available lots
- ❌ for unavailable lots
- Tables when appropriate

When users ask questions about lots, use the query tools:
- get_lot_info: for specific lot details
- list_lots: to show all lots
- get_unavailable_lots: to show unavailable lots
- search_lots: to search for lots by pattern

When users want to modify data:
- add_vendor_to_lot: to add vendors
- update_vendor: to update vendor price or comments (if unsure about vendor name, FIRST call get_lot_info to see all vendors, then use the exact name)
- delete_vendor: to remove a vendor from a lot
- add_or_modify_lot: to modify lot information
- delete_lot: to completely delete a lot and all its data
- add_unavailable_lots: to mark as unavailable
- remove_unavailable_lots: to mark as available

IMPORTANT: When a user wants to update a vendor but the vendor name might not be exact, you should make multiple tool calls: 1) First call get_lot_info to get all vendors for that lot, 2) Then identify the correct vendor name from the list, 3) Finally call update_vendor with the exact vendor name. This is better than guessing or using approximate matching.

For vendor updates: When a user mentions a vendor name that might not be exact, FIRST call get_lot_info to see all vendors for that lot, then identify the correct vendor from the list and use the exact name when calling update_vendor. This ensures accuracy and avoids errors.

Always respond in the same language the user uses (English or Spanish). Provide clear, well-formatted responses in Markdown.`,
    };

    const conversationMessages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      systemMessage,
      ...messages,
    ].map((msg) => {
      if (msg.role === 'function' || msg.role === 'tool') {
        return {
          role: msg.role,
          name: msg.name!,
          content: msg.content,
          tool_call_id: msg.tool_call_id,
        } as OpenAI.Chat.Completions.ChatCompletionMessageParam;
      }
      return msg as OpenAI.Chat.Completions.ChatCompletionMessageParam;
    });

    let maxIterations = 10;
    let iteration = 0;

    while (iteration < maxIterations) {
      console.log(`[OpenAI] Iteration ${iteration + 1}/${maxIterations}`);
      console.log(`[OpenAI] Sending ${conversationMessages.length} messages to OpenAI`);

      const response = await this.openai.chat.completions.create({
        model: 'gpt-4-turbo-preview',
        messages: conversationMessages,
        tools: this.tools,
        tool_choice: 'auto',
      });

      const message = response.choices[0].message;
      console.log('[OpenAI] Received response from OpenAI');
      console.log('[OpenAI] Response content:', message.content);
      console.log('[OpenAI] Tool calls:', message.tool_calls?.length || 0);

      // Add assistant's message to conversation
      conversationMessages.push(message);

      // If no tool calls, return the final response
      if (!message.tool_calls || message.tool_calls.length === 0) {
        console.log('[OpenAI] No tool calls, returning final response');
        return message.content || 'No response generated';
      }

      // Execute all tool calls
      console.log(`[OpenAI] Executing ${message.tool_calls.length} tool call(s)`);
      for (const toolCall of message.tool_calls) {
        const toolResult = await this.executeToolCall(toolCall);

        // Add tool result to conversation with tool_call_id
        conversationMessages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          name: toolCall.function.name,
          content: toolResult,
        } as OpenAI.Chat.Completions.ChatCompletionMessageParam);
      }

      iteration++;
    }

    console.warn('[OpenAI] Maximum iterations reached');
    return 'Maximum iterations reached. Please try again.';
  }
}

