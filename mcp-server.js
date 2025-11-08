import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from 'zod';
import express from 'express';
import cds from '@sap/cds';

const app = express();
const port = process.env.PORT || 3001;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Step 1️⃣ Create MCP Server
const server = new McpServer({
    name: "sap-cap-mcp-server",
    version: "1.0.0"
});

// Initialize CAP connection (will be set after server starts)
let capService = null;
let isCapReady = false;

// Initialize CAP in a safer way
async function initializeCAP() {
    try {
        console.error('🔄 Connecting to CAP database...');
        await cds.connect('db');
        
        // For direct CQL queries, use cds.db
        capService = cds.db;
        isCapReady = true;
        
        console.error('✅ CAP database connected successfully');
    } catch (error) {
        console.error('❌ Failed to connect CAP:', error);
        console.error('Stack:', error.stack);
        // Don't exit - allow health checks to work
        isCapReady = false;
    }
}

// Step 2️⃣ Register Tools BEFORE connecting to transport

// Tool 1: Get all tasks
server.tool(
    'get_tasks',
    'Get all tasks from SAP CAP',
    {},
    async () => {
        try {
            if (!isCapReady || !capService) {
                return {
                    content: [{
                        type: 'text',
                        text: 'CAP service is not ready. Please wait for initialization.'
                    }],
                    isError: true
                };
            }
            
            const tasks = await capService.run(SELECT.from('my.mcp.Tasks'));
            return {
                content: [{
                    type: 'text',
                    text: JSON.stringify(tasks, null, 2)
                }]
            };
        } catch (error) {
            console.error('Error in get_tasks:', error);
            return {
                content: [{
                    type: 'text',
                    text: `Error retrieving tasks: ${error.message}`
                }],
                isError: true
            };
        }
    }
);

// Tool 2: Create a new task
server.tool(
    'create_task',
    'Create a new task',
    {
        title: z.string().describe('Task title'),
        description: z.string().optional().describe('Task description'),
        status: z.enum(['OPEN', 'IN_PROGRESS', 'DONE']).optional().describe('Task status (default: OPEN)')
    },
    async ({ title, description, status }) => {
        try {
            if (!isCapReady || !capService) {
                return {
                    content: [{
                        type: 'text',
                        text: 'CAP service is not ready. Please wait for initialization.'
                    }],
                    isError: true
                };
            }
            
            if (!title) {
                return {
                    content: [{
                        type: 'text',
                        text: 'Title is required to create a task.'
                    }],
                    isError: true
                };
            }
            
            // Create task using CQL
            const taskData = {
                title: title,
                description: description || '',
                status: status || 'OPEN',
                createdAt: new Date().toISOString()
            };
            
            const result = await capService.run(
                INSERT.into('my.mcp.Tasks').entries(taskData)
            );
            
            // Fetch the created task
            const newTask = await capService.run(
                SELECT.from('my.mcp.Tasks').where({ title: title }).limit(1)
            );
            
            return {
                content: [{
                    type: 'text',
                    text: `Task created successfully:\n${JSON.stringify(newTask[0] || taskData, null, 2)}`
                }]
            };
        } catch (error) {
            console.error('Error in create_task:', error);
            return {
                content: [{
                    type: 'text',
                    text: `Error creating task: ${error.message}`
                }],
                isError: true
            };
        }
    }
);

// Tool 3: Update task status
server.tool(
    'update_task_status',
    'Update task status',
    {
        taskId: z.string().describe('Task ID or UUID'),
        status: z.enum(['OPEN', 'IN_PROGRESS', 'DONE']).describe('New status (OPEN, IN_PROGRESS, DONE)')
    },
    async ({ taskId, status }) => {
        try {
            if (!isCapReady || !capService) {
                return {
                    content: [{
                        type: 'text',
                        text: 'CAP service is not ready. Please wait for initialization.'
                    }],
                    isError: true
                };
            }
            
            if (!taskId || !status) {
                return {
                    content: [{
                        type: 'text',
                        text: 'Both taskId and status are required.'
                    }],
                    isError: true
                };
            }
            
            // Update task using CQL
            await capService.run(
                UPDATE('my.mcp.Tasks')
                    .set({ status: status })
                    .where({ ID: taskId })
            );
            
            // Fetch updated task
            const updatedTask = await capService.run(
                SELECT.from('my.mcp.Tasks').where({ ID: taskId })
            );
            
            if (updatedTask.length === 0) {
                return {
                    content: [{
                        type: 'text',
                        text: `Task with ID ${taskId} not found.`
                    }],
                    isError: true
                };
            }
            
            return {
                content: [{
                    type: 'text',
                    text: `Task updated successfully:\n${JSON.stringify(updatedTask[0], null, 2)}`
                }]
            };
        } catch (error) {
            console.error('Error in update_task_status:', error);
            return {
                content: [{
                    type: 'text',
                    text: `Error updating task: ${error.message}`
                }],
                isError: true
            };
        }
    }
);

// Step 3️⃣ Initialize MCP HTTP Transport AFTER registering tools
console.error('🔄 Initializing StreamableHTTPServerTransport...');
let transport;
try {
    transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined
    });

    await server.connect(transport);
    console.error('✅ StreamableHTTPServerTransport connected at /mcp');
} catch (error) {
    console.error('❌ Failed to connect transport:', error);
    process.exit(1);
}

// Health endpoint
app.get('/health', (req, res) => {
    res.json({
        status: isCapReady ? 'healthy' : 'initializing',
        service: 'SAP CAP MCP HTTP Server',
        timestamp: new Date().toISOString(),
        capConnected: isCapReady,
        environment: process.env.NODE_ENV || 'development'
    });
});

app.get('/', (req, res) => {
    res.json({
        service: 'SAP CAP MCP HTTP Server',
        status: 'running',
        capReady: isCapReady,
        endpoints: {
            health: '/health (GET)',
            mcp: '/mcp (POST)'
        },
        tools: [
            'get_tasks',
            'create_task',
            'update_task_status'
        ],
        message: 'POST MCP JSON-RPC requests to /mcp endpoint'
    });
});

app.post('/mcp', async (req, res) => {
    console.log("___________________________________________________________________________________");
    console.log('Received MCP request:', JSON.stringify(req.body, null, 2));
    
    if (!isCapReady) {
        console.error('CAP service not ready yet');
    }
    
    try {
        await transport.handleRequest(req, res, req.body);
    } catch (error) {
        console.error('Error handling MCP request:', error);
        console.error('Stack:', error.stack);
        if (!res.headersSent) {
            res.status(500).json({
                jsonrpc: '2.0',
                error: {
                    code: -32603,
                    message: error.message || 'Internal error',
                },
                id: req.body?.id || null,
            });
        }
    }
});

// Start server first, then initialize CAP
app.listen(port, async () => {
    console.error(`🚀 SAP CAP MCP HTTP Server running on port ${port}`);
    console.error(`📍 Health: http://localhost:${port}/health`);
    console.error(`📍 MCP: http://localhost:${port}/mcp (POST)`);
    console.error(`📍 Tools: get_tasks, create_task, update_task_status`);
    
    // Initialize CAP after server is listening
    await initializeCAP();
});