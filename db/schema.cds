namespace my.mcp;

entity Tasks {
    key ID : UUID;
    title : String(100);
    description : String(500);
    status : String(20);
    createdAt : Timestamp;
}