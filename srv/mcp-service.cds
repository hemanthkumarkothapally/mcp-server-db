using my.mcp from '../db/schema';

service MCPService {
    entity Tasks as projection on mcp.Tasks;
    
    action createTask(title: String, description: String) returns Tasks;
    action updateTaskStatus(ID: UUID, status: String) returns Tasks;
}