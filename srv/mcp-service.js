const cds = require('@sap/cds');

module.exports = cds.service.impl(async function() {
    const { Tasks } = this.entities;

    this.on('createTask', async (req) => {
        const { title, description } = req.data;
        const task = await INSERT.into(Tasks).entries({
            ID: cds.utils.uuid(),
            title,
            description,
            status: 'OPEN',
            createdAt: new Date().toISOString()
        });
        return await SELECT.one.from(Tasks).where({ ID: task.ID });
    });

    this.on('updateTaskStatus', async (req) => {
        const { ID, status } = req.data;
        await UPDATE(Tasks).set({ status }).where({ ID });
        return await SELECT.one.from(Tasks).where({ ID });
    });
});