import { FC } from 'react';

import { AssistantOverrides } from '@green-api/whatsapp-calls';
import { Button, Drawer, Form, Input, Select } from 'antd';

import { loadAssistantSettings, saveAssistantSettings } from 'common/assistant-settings';

interface AssistantPanelProps {
  open: boolean;
  onClose: () => void;
}

const PROVIDERS = [
  { value: '', label: 'Auto (by the key)' },
  { value: 'openai', label: 'OpenAI' },
  { value: 'gemini', label: 'Gemini' },
  { value: 'yandex', label: 'Yandex' },
  { value: 'azure', label: 'Azure OpenAI' },
];

/**
 * Settings for "Hand to the assistant". They go to the server on top of the instance
 * settings, so an empty field means "whatever the instance has".
 */
const AssistantPanel: FC<AssistantPanelProps> = ({ open, onClose }) => {
  const [form] = Form.useForm<AssistantOverrides>();

  const onSave = (values: AssistantOverrides) => {
    saveAssistantSettings(values);
    onClose();
  };

  return (
    <Drawer title="Voice assistant" width={420} open={open} onClose={onClose} destroyOnClose>
      <Form
        form={form}
        layout="vertical"
        initialValues={{ provider: '', ...loadAssistantSettings() }}
        onFinish={onSave}
      >
        <Form.Item name="provider" label="Provider">
          <Select options={PROVIDERS} />
        </Form.Item>
        <Form.Item
          name="apiKey"
          label="API key"
          extra="Sent to the server from this browser. In production keep it in the instance settings."
        >
          <Input.Password autoComplete="off" />
        </Form.Item>
        <Form.Item name="model" label="Model">
          <Input />
        </Form.Item>
        <Form.Item name="voice" label="Voice">
          <Input />
        </Form.Item>
        <Form.Item name="prompt" label="Prompt">
          <Input.TextArea rows={4} />
        </Form.Item>
        <Form.Item name="folderId" label="Folder" extra="Yandex Cloud folder">
          <Input />
        </Form.Item>
        <Form.Item name="baseUrl" label="Base URL" extra="Azure or a proxy, wss:// only">
          <Input />
        </Form.Item>
        <Button type="primary" htmlType="submit">
          Save
        </Button>
        <p className="assistant-panel__note">Empty fields are taken from the instance settings.</p>
      </Form>
    </Drawer>
  );
};

export default AssistantPanel;
