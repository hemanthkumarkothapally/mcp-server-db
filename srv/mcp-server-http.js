const { Server } = require('@modelcontextprotocol/sdk/server/index.js');
const { SSEServerTransport } = require('@modelcontextprotocol/sdk/server/sse.js');
const {
    CallToolRequestSchema,
    ListToolsRequestSchema,
} = require('@modelcontextprotocol/sdk/types.js');
const express = require('express');
const cds = require('@sap/cds');

const app = express();
app.use(express.json());

class MCPHTTPServer {
    constructor() {
        this.server = new Server(
            {
                name: 'sap-cap-mcp-server',
                version: '1.0.0',
            },
            {
                capabilities: {
                    tools: {},
                },
            }
        );

        this.setupHandlers();
    }

    setupHandlers() {
        // List available tools
        this.server.setRequestHandler(ListToolsRequestSchema, async () => {
            return {
                tools: [
                    {
                        name: 'get_tasks',
                        description: 'Get all tasks from SAP CAP database',
                        inputSchema: {
                            type: 'object',
                            properties: {},
                        },
                    },
                    {
                        name: 'create_task',
                        description: 'Create a new task in SAP CAP',
                        inputSchema: {
                            type: 'object',
                            properties: {
                                title: { 
                                    type: 'string',
                                    description: 'Task title'
                                },
                                description: { 
                                    type: 'string',
                                    description: 'Task description'
                                },
                            },
                            required: ['title'],
                        },
                    },
                    {
                        name: 'update_task_status',
                        description: 'Update the status of an existing task',
                        inputSchema: {
                            type: 'object',
                            properties: {
                                taskId: { 
                                    type: 'string',
                                    description: 'Task UUID'
                                },
                                status: { 
                                    type: 'string',
                                    description: 'Status: OPEN, IN_PROGRESS, or DONE',
                                    enum: ['OPEN', 'IN_PROGRESS', 'DONE']
                                },
                            },
                            required: ['taskId', 'status'],
                        },
                    },
                    {
                        name: 'get_task_by_id',
                        description: 'Get a specific task by its ID',
                        inputSchema: {
                            type: 'object',
                            properties: {
                                taskId: {
                                    type: 'string',
                                    description: 'Task UUID'
                                }
                            },
                            required: ['taskId']
                        }
                    }
                ],
            };
        });

        // Handle tool calls
        this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
            const { name, arguments: args } = request.params;

            try {
                // Connect to CAP service
                const srv = await cds.connect.to('MCPService');

                switch (name) {
                    case 'get_tasks':
                        const tasks = await srv.run(SELECT.from('my.mcp.Tasks'));
                        return {
                            content: [
                                {
                                    type: 'text',
                                    text: JSON.stringify(tasks, null, 2),
                                },
                            ],
                        };

                    case 'get_task_by_id':
                        const task = await srv.run(
                            SELECT.one.from('my.mcp.Tasks').where({ ID: args.taskId })
                        );
                        return {
                            content: [
                                {
                                    type: 'text',
                                    text: task 
                                        ? JSON.stringify(task, null, 2)
                                        : 'Task not found',
                                },
                            ],
                        };

                    case 'create_task':
                        const newTask = await srv.createTask(args.title, args.description || '');
                        return {
                            content: [
                                {
                                    type: 'text',
                                    text: `Task created successfully:\n${JSON.stringify(newTask, null, 2)}`,
                                },
                            ],
                        };

                    case 'update_task_status':
                        const updatedTask = await srv.updateTaskStatus(args.taskId, args.status);
                        return {
                            content: [
                                {
                                    type: 'text',
                                    text: `Task status updated:\n${JSON.stringify(updatedTask, null, 2)}`,
                                },
                            ],
                        };

                    default:
                        throw new Error(`Unknown tool: ${name}`);
                }
            } catch (error) {
                return {
                    content: [
                        {
                            type: 'text',
                            text: `Error: ${error.message}`,
                        },
                    ],
                    isError: true,
                };
            }
        });
    }

    getServer() {
        return this.server;
    }
}

async function startServer() {
    try {
        // Initialize CAP
        await cds.connect('db');
        console.log('✓ CAP database connected');

        const mcpServer = new MCPHTTPServer();
        
        // SSE endpoint for MCP protocol
        app.get('/mcp', async (req, res) => {
            console.log('New MCP client connection');
            
            const transport = new SSEServerTransport('/mcp/messages', res);
            await mcpServer.getServer().connect(transport);
        });

        // Health check
        app.get('/health', (req, res) => {
            res.json({ status: 'ok', service: 'SAP CAP MCP Server' });
        });

        // CORS for n8n
        app.use((req, res, next) => {
            res.header('Access-Control-Allow-Origin', '*');
            res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
            res.header('Access-Control-Allow-Headers', 'Content-Type');
            if (req.method === 'OPTIONS') {
                return res.sendStatus(200);
            }
            next();
        });

        const PORT = process.env.PORT || 3001;
        app.listen(PORT, () => {
            console.log(`\n🚀 SAP CAP MCP Server running on http://localhost:${PORT}`);
            console.log(`📡 MCP Endpoint: http://localhost:${PORT}/mcp`);
            console.log(`❤️  Health Check: http://localhost:${PORT}/health\n`);
        });
    } catch (error) {
        console.error('Failed to start server:', error);
        process.exit(1);
    }
}

startServer();